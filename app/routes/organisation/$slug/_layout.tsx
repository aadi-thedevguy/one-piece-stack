import { invariantResponse } from "@epic-web/invariant";
import type { SEOHandle } from "@nasa-gcn/remix-seo";
import { Building2, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Link, NavLink, Outlet } from "react-router";
import { OrganisationRoleBadge } from "~/components/organisation/role-badge";
import { Badge } from "~/components/ui/badge";
import { requireOrgMember } from "~/lib/auth/organisation.server";
import { getOrganisationBillingStateByOrgId } from "~/lib/billing.server";
import { prisma } from "~/lib/db.server";
import {
  formatOrgRoleLabel,
  getOrganisationSeatSummary,
  ORG_ROLE_OWNER,
} from "~/lib/organisation";
import {
  activePendingInviteWhere,
  expireStaleOrganisationInvites,
} from "~/lib/organisation.server";
import { cn } from "~/lib/utils";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/_layout";

export const handle: SEOHandle = {
  getSitemapEntries: () => null,
};

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

export async function loader({ request, params }: Route.LoaderArgs) {
  const slug = params.slug;
  invariantResponse(slug, "Organisation slug required", { status: 400 });
  const context = await requireOrgMember(request, slug);

  await expireStaleOrganisationInvites(context.organisation.id);

  const [memberCount, pendingInviteCount, billingState] = await Promise.all([
    prisma.organisationMember.count({
      where: { organisationId: context.organisation.id },
    }),
    prisma.organisationInvite.count({
      where: activePendingInviteWhere(context.organisation.id),
    }),
    getOrganisationBillingStateByOrgId(context.organisation.id),
  ]);

  const seats = getOrganisationSeatSummary({
    memberCount,
    pendingInviteCount,
    maxSeats: billingState?.maxSeats ?? context.organisation.maxSeats,
  });

  return {
    organisation: context.organisation,
    roleName: context.membership?.role.name ?? null,
    isSuperadmin: context.isSuperadmin,
    billingState,
    seats,
  };
}

export default function OrganisationLayout({
  loaderData,
}: Route.ComponentProps) {
  const { organisation, roleName, isSuperadmin, billingState, seats } =
    loaderData;
  const seatLabel = seats.isLimited
    ? `${seats.seatsUsed} / ${seats.maxSeats} seats`
    : `${seats.memberCount} members · unlimited seats`;
  const isOwner = roleName === ORG_ROLE_OWNER;

  return (
    <div className="container mx-auto max-w-6xl py-8">
      <div className="mb-8 space-y-5 border-b pb-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-muted-foreground text-sm">
              <Building2 className="h-4 w-4" />
              <Link
                className="underline-offset-4 hover:underline"
                to={
                  isSuperadmin
                    ? "/superadmin/organizations"
                    : `/organisation/${organisation.slug}/dashboard`
                }
              >
                {isSuperadmin ? "Superadmin Organisations" : "Organisation"}
              </Link>
              <span>/</span>
              <span>{organisation.slug}</span>
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-bold text-3xl tracking-tight">
                {organisation.name}
              </h1>
              {roleName ? (
                <OrganisationRoleBadge roleName={roleName} />
              ) : (
                <Badge variant="secondary">Superadmin View</Badge>
              )}
              {billingState ? (
                <Badge
                  variant={
                    billingState.isExpired
                      ? "destructive"
                      : billingState.isPaid
                        ? "default"
                        : "outline"
                  }
                >
                  {billingState.isPaid
                    ? `${billingState.planName} Plan`
                    : billingState.isTrial
                      ? `Free Trial · ${billingState.daysRemaining}d left`
                      : "Trial Expired"}
                </Badge>
              ) : null}
            </div>
            <p className="flex flex-wrap items-center gap-3 text-muted-foreground text-sm">
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-4 w-4" />
                Team members {seats.memberCount}
              </span>
              <Badge variant="outline">{seatLabel}</Badge>
              <span>
                {roleName
                  ? `Your role: ${formatOrgRoleLabel(roleName)}`
                  : "Access: Platform Superadmin"}
              </span>
            </p>
          </div>
        </div>

        <nav
          aria-label="Organisation sections"
          className="flex flex-wrap gap-2"
        >
          <OrgNavLink
            end={false}
            to={`/organisation/${organisation.slug}/dashboard`}
          >
            Members & roles
          </OrgNavLink>
          {isOwner ? (
            <OrgNavLink end to="/admin/dashboard">
              Admin user management
            </OrgNavLink>
          ) : null}
          <OrgNavLink end to="/plans">
            Plans & seats
          </OrgNavLink>
          {isSuperadmin ? (
            <OrgNavLink end to="/superadmin/organizations">
              All organisations
            </OrgNavLink>
          ) : null}
        </nav>
      </div>
      <Outlet />
    </div>
  );
}

function OrgNavLink({
  to,
  children,
  end,
}: {
  to: string;
  children: ReactNode;
  end?: boolean;
}) {
  return (
    <NavLink
      className={({ isActive }) =>
        cn(
          "rounded-md px-3 py-1.5 font-medium text-sm transition-colors",
          isActive
            ? "bg-foreground text-background"
            : "text-muted-foreground hover:bg-muted hover:text-foreground"
        )
      }
      end={end}
      to={to}
    >
      {children}
    </NavLink>
  );
}
