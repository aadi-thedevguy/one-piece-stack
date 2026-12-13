import { invariantResponse } from "@epic-web/invariant";
import type { SEOHandle } from "@nasa-gcn/remix-seo";
import { Form, Link } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { OrganisationRoleBadge } from "~/components/organisation/role-badge";
import { Button, buttonVariants } from "~/components/ui/button";
import { trackEvent } from "~/lib/analytics.server";
import { requireUserId } from "~/lib/auth/auth.server";
import { getOrganisationBillingStateByOrgId } from "~/lib/billing.server";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import { formatOrgRoleLabel } from "~/lib/organisation";
import { redirectWithToast } from "~/lib/toast.server";
import { requireUserMiddleware } from "~/middleware.server";
import type { Route } from "./+types/$token";

export const handle: SEOHandle = {
  getSitemapEntries: () => null,
};

export const middleware = [requireUserMiddleware];

export async function loader({ request, params }: Route.LoaderArgs) {
  const userId = await requireUserId(request);
  const token = params.token;
  invariantResponse(token, "Invite token required", { status: 400 });

  const invite = await prisma.organisationInvite.findUnique({
    where: { token },
    select: {
      id: true,
      email: true,
      status: true,
      expiresAt: true,
      organisation: { select: { id: true, name: true, slug: true } },
      role: { select: { id: true, name: true } },
    },
  });
  invariantResponse(invite, "Invite not found", { status: 404 });

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true, name: true, username: true },
  });

  const isExpired = invite.expiresAt.getTime() < Date.now();
  if (isExpired && invite.status === "pending") {
    await prisma.organisationInvite.update({
      where: { id: invite.id },
      data: { status: "expired", pendingEmail: null },
    });
    invite.status = "expired";
  }

  const isPending = invite.status === "pending";
  const emailMatches = user.email.toLowerCase() === invite.email.toLowerCase();

  const existingMembership = await prisma.organisationMember.findUnique({
    where: { userId },
    select: {
      id: true,
      organisationId: true,
      organisation: { select: { name: true, slug: true } },
    },
  });

  const alreadyMemberOfInvitedOrg =
    existingMembership?.organisationId === invite.organisation.id;
  const belongsToOtherOrg = Boolean(
    existingMembership && !alreadyMemberOfInvitedOrg
  );

  return {
    invite,
    userEmail: user.email,
    isExpired,
    isPending,
    emailMatches,
    alreadyMember: alreadyMemberOfInvitedOrg,
    belongsToOtherOrg,
    otherOrganisation: belongsToOtherOrg
      ? (existingMembership?.organisation ?? null)
      : null,
  };
}

export async function action({ request, params }: Route.ActionArgs) {
  const userId = await requireUserId(request);
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  const token = params.token;
  invariantResponse(token, "Invite token required", { status: 400 });

  const invite = await prisma.organisationInvite.findUnique({
    where: { token },
    select: {
      id: true,
      email: true,
      status: true,
      expiresAt: true,
      roleId: true,
      role: { select: { name: true } },
      organisation: { select: { id: true, slug: true, name: true } },
    },
  });
  invariantResponse(invite, "Invite not found", { status: 404 });

  if (invite.status !== "pending") {
    return redirectWithToast(`/invites/${token}`, {
      type: "error",
      title: "Invite unavailable",
      description: "This invite is no longer pending.",
    });
  }

  if (invite.expiresAt.getTime() < Date.now()) {
    await prisma.organisationInvite.update({
      where: { id: invite.id },
      data: { status: "expired", pendingEmail: null },
    });
    return redirectWithToast(`/invites/${token}`, {
      type: "error",
      title: "Invite expired",
      description: "Ask your organisation Owner to send a new invite.",
    });
  }

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true, organisationId: true },
  });

  if (user.email.toLowerCase() !== invite.email.toLowerCase()) {
    return redirectWithToast(`/invites/${token}`, {
      type: "error",
      title: "Email mismatch",
      description: `Sign in as ${invite.email} to accept this invite.`,
    });
  }

  const billingState = await getOrganisationBillingStateByOrgId(
    invite.organisation.id
  );
  if (billingState?.isExpired) {
    return redirectWithToast(`/invites/${token}`, {
      type: "error",
      title: "Organisation trial expired",
      description:
        "This organisation must upgrade to a paid plan before adding new members.",
    });
  }

  try {
    await prisma.$transaction(async (tx) => {
      const existingMembership = await tx.organisationMember.findUnique({
        where: { userId },
        select: { organisationId: true },
      });

      if (
        existingMembership &&
        existingMembership.organisationId !== invite.organisation.id
      ) {
        throw new Error("ALREADY_IN_ANOTHER_ORG");
      }

      const accepted = await tx.organisationInvite.updateMany({
        where: {
          id: invite.id,
          status: "pending",
          expiresAt: { gt: new Date() },
        },
        data: { status: "accepted", pendingEmail: null },
      });

      if (accepted.count !== 1) {
        throw new Error("INVITE_NOT_PENDING");
      }

      if (!existingMembership) {
        await tx.organisationMember.create({
          data: {
            userId,
            organisationId: invite.organisation.id,
            roleId: invite.roleId,
          },
        });
      }

      await tx.user.update({
        where: { id: userId },
        data: { organisationId: invite.organisation.id },
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message === "ALREADY_IN_ANOTHER_ORG") {
      return redirectWithToast(`/invites/${token}`, {
        type: "error",
        title: "Single organisation limit",
        description:
          "This account already belongs to another organisation. Sign up with a separate email if needed.",
      });
    }
    if (error instanceof Error && error.message === "INVITE_NOT_PENDING") {
      return redirectWithToast(`/invites/${token}`, {
        type: "error",
        title: "Invite unavailable",
        description: "This invite was already used or revoked.",
      });
    }
    throw error;
  }

  await trackEvent({
    type: "organisation.invite.accepted",
    userId,
    organisationId: invite.organisation.id,
    userRole: invite.role.name,
  });

  return redirectWithToast(
    `/organisation/${invite.organisation.slug}/dashboard`,
    {
      type: "success",
      title: "Invite accepted",
      description: `Welcome to ${invite.organisation.name}.`,
    }
  );
}

export const meta: Route.MetaFunction = ({ loaderData }) => [
  {
    title: loaderData?.invite
      ? `Join ${loaderData.invite.organisation.name} | One Piece App`
      : "Organisation Invite | One Piece App",
  },
];

export default function AcceptOrganisationInviteRoute({
  loaderData,
}: Route.ComponentProps) {
  const {
    invite,
    userEmail,
    isExpired,
    isPending,
    emailMatches,
    alreadyMember,
    belongsToOtherOrg,
    otherOrganisation,
  } = loaderData;

  const canAccept =
    isPending &&
    !isExpired &&
    emailMatches &&
    !alreadyMember &&
    !belongsToOtherOrg;

  return (
    <div className="container mx-auto max-w-xl py-16">
      <div className="space-y-4 rounded-lg border bg-muted/30 p-8">
        <h1 className="font-bold text-3xl tracking-tight">
          Organisation invite
        </h1>
        <p className="text-muted-foreground">
          You were invited to join <strong>{invite.organisation.name}</strong>{" "}
          as {formatOrgRoleLabel(invite.role.name)}.
        </p>
        <div className="flex items-center gap-2">
          <OrganisationRoleBadge roleName={invite.role.name} />
        </div>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Invite email</dt>
            <dd>{invite.email}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Signed in as</dt>
            <dd>{userEmail}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Status</dt>
            <dd className="capitalize">{invite.status}</dd>
          </div>
        </dl>

        {alreadyMember ? (
          <Link
            className={buttonVariants()}
            to={`/organisation/${invite.organisation.slug}/dashboard`}
          >
            Open organisation
          </Link>
        ) : null}

        {belongsToOtherOrg ? (
          <div className="space-y-3 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm">
            <p className="font-medium text-destructive">
              Your account is already linked to{" "}
              {otherOrganisation?.name ?? "another organisation"}.
            </p>
            <p className="text-muted-foreground">
              Each user can only belong to a single organisation. Ask your admin
              to invite an unused email address if you want to join with a new
              account.
            </p>
          </div>
        ) : null}

        {canAccept ? (
          <Form method="POST">
            <AuthenticityTokenInput />
            <Button className="w-full" type="submit">
              Accept invite
            </Button>
          </Form>
        ) : null}

        {!emailMatches && isPending ? (
          <p className="text-destructive text-sm">
            Sign in with {invite.email} to accept this invite.
          </p>
        ) : null}

        {isExpired ? (
          <p className="text-destructive text-sm">
            This invite has expired. Ask your Owner for a new one.
          </p>
        ) : null}

        {isPending || alreadyMember ? null : (
          <p className="text-muted-foreground text-sm">
            This invite is no longer available.
          </p>
        )}

        <Link
          className={buttonVariants({ variant: "ghost" })}
          to="/organisation"
        >
          My Organisation
        </Link>
      </div>
    </div>
  );
}
