import { invariantResponse } from "@epic-web/invariant";
import { Building2, LayoutDashboard, LogOut, XCircle } from "lucide-react";
import { Img } from "openimg/react";
import {
  Form,
  Link,
  type LoaderFunctionArgs,
  useFetcher,
  useLoaderData,
} from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { GeneralErrorBoundary } from "~/components/layout/error-boundary";
import { Spacer } from "~/components/layout/spacer";
import { Button, buttonVariants } from "~/components/ui/button";
import { adminPlaceholderAvatar } from "~/constants/keys";
import { userIsSuperadmin } from "~/lib/analytics.server";
import { requireUserId } from "~/lib/auth/auth.server";
import { getOrganisationBillingStateForUser } from "~/lib/billing.server";
import { prisma } from "~/lib/db.server";
import { ORG_ROLE_OWNER } from "~/lib/organisation";
import { cn, getUserImgSrc, useDoubleCheck } from "~/lib/utils";
import type { Route } from "./+types/my-profile";

export async function loader({ request }: LoaderFunctionArgs) {
  const userId = await requireUserId(request);

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      username: true,
      name: true,
      createdAt: true,
      id: true,
      image: true,
      roles: { where: { scope: "platform" }, select: { name: true } },
      organisationMemberships: {
        take: 1,
        select: {
          role: { select: { name: true } },
          organisation: { select: { slug: true } },
        },
      },
      subscription: {
        include: {
          plan: true,
          price: true,
        },
      },
    },
  });
  invariantResponse(user, "User not found", { status: 404 });

  const [isSuperadmin, billingState] = await Promise.all([
    userIsSuperadmin(userId),
    getOrganisationBillingStateForUser(userId),
  ]);

  return {
    user,
    userJoinedDisplay: user.createdAt.toLocaleDateString(),
    subscription: user.subscription,
    isSuperadmin,
    billingState,
  };
}

export default function ProfileRoute() {
  const data = useLoaderData<typeof loader>();
  const user = data.user;
  const userDisplayName = user.name ?? user.username;
  const isOrgOwner =
    user.organisationMemberships[0]?.role.name === ORG_ROLE_OWNER;
  const orgSlug = user.organisationMemberships[0]?.organisation.slug ?? null;
  const isSuperadmin = data.isSuperadmin;
  const isAdmin = isOrgOwner || isSuperadmin;

  return (
    <div className="container mt-36 mb-48 flex flex-col items-center justify-center">
      <Spacer size="4xs" />

      <div className="container flex flex-col items-center rounded-3xl bg-muted p-12">
        <div className="relative w-52">
          <div className="absolute -top-40">
            <div className="relative">
              {isAdmin && !user.image ? (
                <img
                  alt={userDisplayName}
                  className="size-52 rounded-full object-cover"
                  height={832}
                  src={adminPlaceholderAvatar}
                  width={832}
                />
              ) : (
                <Img
                  alt={userDisplayName}
                  className="size-52 rounded-full object-cover"
                  height={832}
                  src={getUserImgSrc(data.user.image?.objectKey)}
                  width={832}
                />
              )}
            </div>
          </div>
        </div>

        <Spacer size="sm" />

        <div className="flex flex-col items-center">
          <div className="flex flex-wrap items-center justify-center gap-4">
            <h1 className="text-center text-h2">{userDisplayName}</h1>
          </div>
          <p className="mt-2 text-center text-muted-foreground">
            Joined {data.userJoinedDisplay}
          </p>
          <Form action="/logout" className="mt-3" method="POST">
            <AuthenticityTokenInput />
            <Button size="pill" type="submit" variant="link">
              <LogOut className="scale-125 max-md:scale-150">Logout</LogOut>
            </Button>
          </Form>
          <div className="mt-10 flex gap-4">
            {isOrgOwner && (
              <Link
                className={cn(buttonVariants(), "flex items-center gap-1")}
                to="/admin/dashboard"
              >
                <LayoutDashboard className="h-4 w-4" />
                <span>Admin</span>
              </Link>
            )}
            {isSuperadmin && (
              <Link
                className={cn(buttonVariants(), "flex items-center gap-1")}
                to="/superadmin/dashboard"
              >
                <LayoutDashboard className="h-4 w-4" />
                <span>Analytics</span>
              </Link>
            )}

            <Link
              className={cn(buttonVariants(), "flex items-center gap-1")}
              prefetch="intent"
              to={
                orgSlug ? `/organisation/${orgSlug}/dashboard` : "/organisation"
              }
            >
              <Building2 className="h-4 w-4" />
              <span>My Organisation</span>
            </Link>

            <Link className={buttonVariants()} prefetch="intent" to="/notes">
              Notes
            </Link>
            <Link
              className={buttonVariants()}
              prefetch="intent"
              to="/settings/profile"
            >
              Edit profile
            </Link>
          </div>

          <ProfileSubscriptionCard
            billingState={data.billingState}
            fallbackSubscription={data.subscription}
            isAdmin={isAdmin}
            userId={user.id}
            username={user.username}
          />
        </div>
      </div>
    </div>
  );
}

function ProfileSubscriptionCard({
  billingState,
  fallbackSubscription,
  isAdmin,
  userId,
  username,
}: {
  billingState: Route.ComponentProps["loaderData"]["billingState"];
  fallbackSubscription: Route.ComponentProps["loaderData"]["subscription"];
  isAdmin: boolean;
  userId: string;
  username: string;
}) {
  const fetcher = useFetcher();
  const dc = useDoubleCheck();
  const activeSubscription = billingState
    ? billingState.subscription
    : fallbackSubscription
      ? {
          planName: fallbackSubscription.plan.name,
          planDescription: fallbackSubscription.plan.description,
          status: fallbackSubscription.status,
          currentPeriodEnd: fallbackSubscription.currentPeriodEnd,
          cancelAtPeriodEnd: fallbackSubscription.cancelAtPeriodEnd,
          priceAmount: fallbackSubscription.price.amount,
          priceCurrency: fallbackSubscription.price.currency,
          priceInterval: fallbackSubscription.price.interval,
        }
      : null;
  const cancelTargetUserId = billingState?.ownerUserId ?? userId;

  return (
    <div className="mt-8 w-full max-w-md space-y-4">
      <div className="flex items-center justify-between rounded-lg border bg-card p-4 text-card-foreground shadow-sm">
        <div className="flex items-center gap-4">
          {activeSubscription ? (
            <div className="grid gap-1 text-left">
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-lg">
                  {activeSubscription.planName}
                </h3>
                <span className="rounded-full bg-primary/10 px-2 py-1 text-primary text-xs">
                  {activeSubscription.status}
                </span>
              </div>
              <p className="text-muted-foreground text-sm">
                {activeSubscription.planDescription}
              </p>
              <p className="text-muted-foreground text-sm">
                {activeSubscription.cancelAtPeriodEnd
                  ? `Cancels on ${new Date(activeSubscription.currentPeriodEnd).toLocaleDateString()}`
                  : `Renews on ${new Date(activeSubscription.currentPeriodEnd).toLocaleDateString()}`}
              </p>
              <p className="text-muted-foreground text-sm">
                {(activeSubscription.priceAmount / 100).toLocaleString(
                  "en-US",
                  {
                    style: "currency",
                    currency: activeSubscription.priceCurrency,
                  }
                )}{" "}
                / {activeSubscription.priceInterval}
              </p>
              {billingState ? (
                <p className="text-muted-foreground text-xs">
                  Max seats: {billingState.maxSeats}
                </p>
              ) : null}
            </div>
          ) : (
            <FreePlanStatus billingState={billingState} />
          )}
        </div>
        {isAdmin ? (
          <div className="ml-4 flex flex-col gap-2 sm:flex-row">
            <Link
              className={buttonVariants({ size: "sm" })}
              to={`/plans?redirectTo=users/${username}`}
            >
              {activeSubscription ? "Manage" : "Upgrade"}
            </Link>
            {activeSubscription?.status === "active" && (
              <fetcher.Form
                action="/resources/subscription/cancel"
                method="POST"
              >
                <AuthenticityTokenInput />
                <input name="userId" type="hidden" value={cancelTargetUserId} />
                <Button
                  size="sm"
                  variant={dc.doubleCheck ? "destructive" : "secondary"}
                  {...dc.getButtonProps({ type: "submit" })}
                >
                  {dc.doubleCheck ? "Are you sure?" : "Cancel"}
                  <XCircle className="ml-1 h-4 w-4" />
                </Button>
              </fetcher.Form>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function FreePlanStatus({
  billingState,
}: {
  billingState: Route.ComponentProps["loaderData"]["billingState"];
}) {
  return (
    <div className="text-left">
      <h3 className="font-semibold text-lg">No active subscription</h3>
      {billingState?.isTrial ? (
        <p className="mt-1 font-medium text-primary text-xs">
          You&apos;re on the 15-day trial ({billingState.daysRemaining}{" "}
          {billingState.daysRemaining === 1 ? "day" : "days"} remaining)
        </p>
      ) : billingState?.isExpired ? (
        <p className="mt-1 font-medium text-destructive text-xs">
          Your 15-day trial has expired — upgrade to restore access
        </p>
      ) : (
        <p className="mt-1 text-muted-foreground text-xs">
          Includes a 15-day trial by default
        </p>
      )}
      {billingState ? (
        <p className="mt-1 text-muted-foreground text-xs">
          Max seats: {billingState.maxSeats}
        </p>
      ) : null}
    </div>
  );
}

export const meta: Route.MetaFunction = ({ loaderData }) => {
  const displayName = loaderData?.user.name;
  return [
    { title: `${displayName} | One Piece App` },
    {
      name: "description",
      content: `Profile of ${displayName} on One Piece App`,
    },
  ];
};

export function ErrorBoundary() {
  return (
    <GeneralErrorBoundary
      statusHandlers={{
        404: ({ params }) => (
          <p>No user with the username "{params.username}" exists</p>
        ),
      }}
    />
  );
}
