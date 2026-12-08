import { invariantResponse } from "@epic-web/invariant";
import type { SEOHandle } from "@nasa-gcn/remix-seo";
import { Building2, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Link, NavLink, Outlet } from "react-router";
import { OrganisationRoleBadge } from "~/components/organisation/role-badge";
import { Badge } from "~/components/ui/badge";
import { requireOrgMember } from "~/lib/auth/organisation.server";
import { prisma } from "~/lib/db.server";
import {
  formatOrgRoleLabel,
  getOrganisationSeatSummary,
} from "~/lib/organisation";
import {
  activePendingInviteWhere,
  expireStaleOrganisationInvites,
} from "~/lib/organisation.server";
import { cn } from "~/lib/utils";
import { requireUserMiddleware } from "~/middleware.server";
import type { Route } from "./+types/_layout";

export const handle: SEOHandle = {
  getSitemapEntries: () => null,
};

export const middleware = [requireUserMiddleware];

export async function loader({ request, params }: Route.LoaderArgs) {
  const slug = params.slug;
  invariantResponse(slug, "Organisation slug required", { status: 400 });
  const context = await requireOrgMember(request, slug);

  await expireStaleOrganisationInvites(context.organisation.id);

  const [memberCount, pendingInviteCount, memberships] = await Promise.all([
    prisma.organisationMember.count({
      where: { organisationId: context.organisation.id },
    }),
    prisma.organisationInvite.count({
      where: activePendingInviteWhere(context.organisation.id),
    }),
    prisma.organisationMember.findMany({
      where: { userId: context.userId },
      select: {
        organisation: { select: { name: true, slug: true } },
        role: { select: { name: true } },
      },
      orderBy: { organisation: { name: "asc" } },
    }),
  ]);

  const seats = getOrganisationSeatSummary({
    memberCount,
    pendingInviteCount,
    maxSeats: context.organisation.maxSeats,
  });

  return {
    organisation: context.organisation,
    roleName: context.membership.role.name,
    seats,
    memberships,
  };
}

export default function OrganisationLayout({
  loaderData,
}: Route.ComponentProps) {
  const { organisation, roleName, seats, memberships } = loaderData;
  const seatLabel = seats.isLimited
    ? `${seats.seatsUsed} / ${seats.maxSeats} seats`
    : `${seats.memberCount} members · unlimited seats`;

  return (
    <div className="container mx-auto max-w-6xl py-8">
      <div className="mb-8 space-y-5 border-b pb-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-muted-foreground text-sm">
              <Building2 className="h-4 w-4" />
              <Link
                className="underline-offset-4 hover:underline"
                to="/onboarding/organisation"
              >
                Organisations
              </Link>
              <span>/</span>
              <span>{organisation.slug}</span>
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-bold text-3xl tracking-tight">
                {organisation.name}
              </h1>
              <OrganisationRoleBadge roleName={roleName} />
            </div>
            <p className="flex flex-wrap items-center gap-3 text-muted-foreground text-sm">
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-4 w-4" />
                Team members {seats.memberCount}
              </span>
              <Badge variant="outline">{seatLabel}</Badge>
              <span>Your role: {formatOrgRoleLabel(roleName)}</span>
            </p>
          </div>

          {memberships.length > 1 ? (
            <div className="min-w-[220px] space-y-2">
              <p className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
                Switch organisation
              </p>
              <ul className="space-y-1">
                {memberships.map((membership) => {
                  const isActive =
                    membership.organisation.slug === organisation.slug;
                  return (
                    <li key={membership.organisation.slug}>
                      <Link
                        className={cn(
                          "flex items-center justify-between rounded-md border px-3 py-2 text-sm transition-colors",
                          isActive
                            ? "border-foreground/20 bg-muted"
                            : "hover:bg-muted/60"
                        )}
                        to={`/organisation/${membership.organisation.slug}/dashboard`}
                      >
                        <span className="font-medium">
                          {membership.organisation.name}
                        </span>
                        <OrganisationRoleBadge
                          roleName={membership.role.name}
                        />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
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
          <OrgNavLink end to="/onboarding/organisation">
            All organisations
          </OrgNavLink>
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
