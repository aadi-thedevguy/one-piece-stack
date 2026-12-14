import { CheckIcon } from "lucide-react";
import { useState } from "react";
import {
  type ActionFunctionArgs,
  data,
  Link,
  type LoaderFunctionArgs,
  redirect,
  useLoaderData,
} from "react-router";
import { CheckoutButton } from "~/components/checkout-button";
import { Button, buttonVariants } from "~/components/ui/button";
import { Label } from "~/components/ui/label";
import { Switch } from "~/components/ui/switch";
import { CURRENCIES, INTERVALS, type Interval, PLANS } from "~/constants/index";
import { userIsSuperadmin } from "~/lib/analytics.server";
import { getUserId } from "~/lib/auth/auth.server";
import { getOrganisationBillingStateForUser } from "~/lib/billing.server";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import { checkHoneypot } from "~/lib/honeypot.server";
import { getDefaultCurrency } from "~/lib/locales";
import { ORG_ROLE_OWNER } from "~/lib/organisation";
import { dodoClient } from "~/lib/payment.server";
import { redirectWithToast } from "~/lib/toast.server";
import { cn } from "~/lib/utils";
import type { Route } from "./+types/plans";

export async function action({ request }: ActionFunctionArgs) {
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  checkHoneypot(formData);

  const userId = await getUserId(request);
  if (!userId) {
    return redirect("/login?redirectTo=/plans");
  }
  const planSlug = formData.get("planId") as string;
  const interval = formData.get("interval") as string;

  const [user, isSuperadmin] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        email: true,
        name: true,
        id: true,
        organisationMemberships: {
          take: 1,
          select: { role: { select: { name: true } } },
        },
      },
    }),
    userIsSuperadmin(userId),
  ]);

  const membership = user.organisationMemberships[0];
  if (!isSuperadmin && membership?.role.name !== ORG_ROLE_OWNER) {
    return redirectWithToast("/plans", {
      type: "error",
      title: "Owner required",
      description:
        "Only your organisation's Owner can purchase or change a workspace plan.",
    });
  }

  const defaultCurrency = getDefaultCurrency(request);

  const price = await prisma.price.findFirst({
    where: {
      plan: {
        planID: planSlug,
      },
      interval,
      currency: defaultCurrency,
    },
    select: {
      priceID: true,
    },
  });

  if (!price?.priceID) {
    throw new Error(
      "Price not found for selected plan, interval, and currency."
    );
  }

  const session = await dodoClient.checkoutSessions.create({
    customer: {
      email: user.email,
      name: user.name ?? undefined,
    },
    billing_address: {
      street: "123 Main St",
      city: "New York",
      country: "US",
      state: "NY",
      zipcode: "10001",
    },
    product_cart: [
      {
        product_id: price.priceID,
        quantity: 1,
      },
    ],
    return_url: `${process.env.SERVER_URL}/payment/success`,
  });

  if (!session.checkout_url) {
    throw new Error("Failed to create payment link");
  }

  return redirect(session.checkout_url);
}

export async function loader({ request }: LoaderFunctionArgs) {
  const userId = await getUserId(request);
  const plans = await prisma.plan.findMany({
    where: {
      planID: { not: PLANS.FREE },
    },
    include: {
      prices: true,
      features: true,
    },
    orderBy: {
      maxSeats: "asc",
    },
  });

  const defaultCurrency = getDefaultCurrency(request);
  const url = new URL(request.url);
  const trialExpiredParam = url.searchParams.get("trialExpired") === "1";

  if (!userId) {
    return data({
      user: null,
      billingState: null,
      canManageBilling: false,
      trialExpiredParam,
      defaultCurrency,
      plans,
    });
  }
  const [user, billingState, isSuperadmin] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        organisationMemberships: {
          take: 1,
          select: { role: { select: { name: true } } },
        },
        subscription: {
          include: {
            plan: true,
            price: true,
          },
        },
      },
    }),
    getOrganisationBillingStateForUser(userId),
    userIsSuperadmin(userId),
  ]);

  const roleName = user.organisationMemberships[0]?.role.name ?? null;
  const canManageBilling = isSuperadmin || roleName === ORG_ROLE_OWNER;

  return data({
    user,
    billingState,
    canManageBilling,
    trialExpiredParam,
    defaultCurrency,
    plans,
  });
}

export default function Plans() {
  const {
    user,
    billingState,
    canManageBilling,
    trialExpiredParam,
    defaultCurrency,
    plans,
  } = useLoaderData<typeof loader>();
  const activeSubscription = billingState
    ? billingState.subscription
    : user?.subscription
      ? {
          planId: user.subscription.planId,
          interval: user.subscription.interval,
        }
      : null;
  const [planInterval, setPlanInterval] = useState<Interval | string>(
    activeSubscription?.interval || INTERVALS.MONTH
  );

  return (
    <section>
      <div className="mx-auto max-w-(--breakpoint-xl) px-4 py-8 lg:px-6 lg:py-16">
        {(trialExpiredParam || billingState?.isExpired) && (
          <div className="mx-auto mb-8 max-w-2xl rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-center text-sm">
            <p className="font-semibold text-destructive">
              Your organisation&apos;s 15-day free trial has expired.
            </p>
            <p className="mt-1 text-muted-foreground">
              {canManageBilling
                ? "Choose Starter (10 seats) or Premium (20 seats) below to restore access for you and your team."
                : "Ask your organisation's Owner to subscribe to a paid plan to restore workspace access."}
            </p>
          </div>
        )}

        {billingState?.isTrial && (
          <div className="mx-auto mb-8 max-w-2xl rounded-lg border border-border bg-muted/40 p-4 text-center text-sm">
            <p className="font-medium">
              {billingState.organisationName} is on the 15-day Free Trial (
              {billingState.daysRemaining} day
              {billingState.daysRemaining === 1 ? "" : "s"} remaining ·{" "}
              {billingState.maxSeats} seats).
            </p>
          </div>
        )}

        {user && !canManageBilling && !billingState?.isExpired && (
          <div className="mx-auto mb-8 max-w-2xl rounded-lg border border-border bg-muted/40 p-4 text-center text-muted-foreground text-sm">
            Only your organisation&apos;s Owner can subscribe to or upgrade a
            plan.
          </div>
        )}

        <div className="mx-auto mb-8 max-w-(--breakpoint-md) text-center lg:mb-12">
          <h2 className="mb-4 font-extrabold text-4xl tracking-tight">
            Designed for business teams like yours
          </h2>
          <p className="mb-5 font-light text-gray-500 sm:text-xl">
            Here at Flowbite we focus on markets where technology, innovation,
            and capital can unlock long-term value and drive economic growth
          </p>

          <div className="flex flex-col items-center justify-center gap-4">
            <Label htmlFor="plan-toggle">
              {planInterval === INTERVALS.MONTH ? "Monthly" : "Yearly"}
            </Label>
            <Switch
              checked={planInterval === INTERVALS.YEAR}
              id="plan-toggle"
              onCheckedChange={() =>
                setPlanInterval((prev) =>
                  prev === INTERVALS.MONTH ? INTERVALS.YEAR : INTERVALS.MONTH
                )
              }
            />
          </div>
        </div>
        <div className="flex flex-wrap justify-center gap-6 space-y-8 lg:space-y-0">
          {plans.map((plan) => (
            <PlanCard
              activeSubscription={activeSubscription}
              canManageBilling={canManageBilling}
              defaultCurrency={defaultCurrency}
              key={plan.planID}
              plan={plan}
              planInterval={planInterval}
              userSignedIn={Boolean(user)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function PlanCardAction({
  planId,
  planName,
  planInterval,
  isActive,
  userSignedIn,
  canManageBilling,
  currentSubscriptionPlanId,
}: {
  planId: string;
  planName: string;
  planInterval: Interval | string;
  isActive: boolean;
  userSignedIn: boolean;
  canManageBilling: boolean;
  currentSubscriptionPlanId: string | null;
}) {
  if (!userSignedIn) {
    return (
      <Link className={buttonVariants()} to="/login?redirectTo=/plans">
        Login to Subscribe
      </Link>
    );
  }
  if (isActive) {
    if (!canManageBilling) {
      return (
        <div className="w-full rounded-md border border-green-500/30 bg-green-500/10 py-2 font-medium text-green-700 text-sm dark:text-green-400">
          Current Plan
        </div>
      );
    }
    return (
      <Button className="w-full" disabled type="button">
        Current Plan
      </Button>
    );
  }
  if (!canManageBilling) {
    return null;
  }
  return (
    <CheckoutButton
      currentPlanId={currentSubscriptionPlanId}
      disabled={isActive}
      planId={planId}
      planInterval={planInterval}
      planName={planName}
    />
  );
}

function PlanCard({
  plan,
  planInterval,
  defaultCurrency,
  activeSubscription,
  userSignedIn,
  canManageBilling,
}: {
  plan: Route.ComponentProps["loaderData"]["plans"][number];
  planInterval: Interval | string;
  defaultCurrency: string;
  activeSubscription: { planId: string; interval: string } | null;
  userSignedIn: boolean;
  canManageBilling: boolean;
}) {
  const price = plan.prices.find(
    (p) => p.interval === planInterval && p.currency === defaultCurrency
  );
  const priceAmount = price ? price.amount / 100 : 0;
  const isActive =
    activeSubscription?.planId === plan.id &&
    activeSubscription?.interval === planInterval;
  const intervalLabel = planInterval === INTERVALS.MONTH ? "/mo" : "/yr";

  return (
    <div
      className={cn(
        "relative mx-auto flex min-w-2xs max-w-lg flex-col rounded-xl border border-border p-6 text-center shadow-sm xl:p-8",
        {
          "border-yellow-500 dark:border-yellow-300": plan.isPopular,
          "border-green-500 dark:border-green-400": isActive,
        }
      )}
    >
      {plan.isPopular && !isActive && (
        <div className="absolute top-5 -right-3.5 -rotate-90 rounded-tl-full rounded-bl-full bg-yellow-500 px-3 py-2 font-medium text-black text-xs uppercase dark:bg-yellow-300">
          popular
        </div>
      )}
      {isActive && (
        <div className="absolute top-5 -right-3.5 -rotate-90 rounded-tl-full rounded-bl-full bg-green-500 px-3 py-2 font-medium text-white text-xs uppercase dark:bg-green-400">
          Active
        </div>
      )}
      <h3 className="mb-2 font-semibold text-2xl">{plan.name}</h3>
      <p className="mb-3 font-medium text-primary text-sm">
        Up to {plan.maxSeats} seats
      </p>
      <p className="font-light text-gray-500 sm:text-lg">{plan.description}</p>

      <h5 className="my-4 flex items-center justify-center font-bold text-5xl">
        {defaultCurrency === CURRENCIES.EUR ? "€" : "$"}
        {priceAmount}
        <small className="relative top-2 left-1 text-gray-400 text-lg">
          {intervalLabel}
        </small>
      </h5>
      <ul className="my-8 space-y-4 text-left">
        {plan.features.map((feature) => (
          <li className="flex items-center space-x-3" key={feature.id}>
            <CheckIcon aria-hidden className="text-green-300" />
            <span>{feature.description}</span>
          </li>
        ))}
      </ul>
      <PlanCardAction
        canManageBilling={canManageBilling}
        currentSubscriptionPlanId={activeSubscription?.planId ?? null}
        isActive={isActive}
        planId={plan.planID}
        planInterval={planInterval}
        planName={plan.name}
        userSignedIn={userSignedIn}
      />
    </div>
  );
}
