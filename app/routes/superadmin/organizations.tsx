import { invariantResponse } from "@epic-web/invariant";
import { Building2, ExternalLink } from "lucide-react";
import {
  data,
  Link,
  type LoaderFunctionArgs,
  redirect,
  useLoaderData,
  useSearchParams,
} from "react-router";
import { SearchBar } from "~/components/layout/search-bar";
import { Badge } from "~/components/ui/badge";
import { buttonVariants } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { userIdContext } from "~/context";
import { userIsSuperadmin } from "~/lib/analytics.server";
import { prisma } from "~/lib/db.server";
import { ORG_ROLE_OWNER } from "~/lib/organisation";
import { activePendingInviteWhere } from "~/lib/organisation.server";
import { requireUserMiddleware } from "~/middleware.server";

export const middleware = [requireUserMiddleware];

export async function loader({ request, context }: LoaderFunctionArgs) {
  const userId = context.get(userIdContext) as string;
  invariantResponse(Boolean(userId), "Unauthorized", { status: 401 });

  const allowed = await userIsSuperadmin(userId);
  if (!allowed) {
    throw redirect("/");
  }

  const url = new URL(request.url);
  const search = url.searchParams.get("search")?.trim() || "";

  const organisations = await prisma.organisation.findMany({
    where: search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { slug: { contains: search, mode: "insensitive" } },
          ],
        }
      : undefined,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      slug: true,
      maxSeats: true,
      trialEndsAt: true,
      createdAt: true,
      _count: {
        select: {
          members: true,
          events: true,
        },
      },
      members: {
        where: { role: { name: ORG_ROLE_OWNER } },
        take: 1,
        select: {
          user: {
            select: {
              email: true,
              username: true,
              subscription: {
                select: {
                  status: true,
                  currentPeriodEnd: true,
                  plan: { select: { name: true, maxSeats: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  const now = new Date();
  const rows = await Promise.all(
    organisations.map(async (org) => {
      const pendingInvites = await prisma.organisationInvite.count({
        where: activePendingInviteWhere(org.id),
      });
      const owner = org.members[0]?.user;
      const sub = owner?.subscription;
      const isPaid = Boolean(
        sub &&
          (sub.status === "active" || sub.status === "trialing") &&
          sub.currentPeriodEnd > now
      );
      const isExpired =
        !isPaid && org.trialEndsAt !== null && org.trialEndsAt <= now;

      return {
        id: org.id,
        name: org.name,
        slug: org.slug,
        ownerLabel: owner?.email ?? owner?.username ?? "—",
        memberCount: org._count.members,
        pendingInvites,
        maxSeats: isPaid
          ? (sub?.plan.maxSeats ?? org.maxSeats ?? 3)
          : (org.maxSeats ?? 3),
        eventsCount: org._count.events,
        statusLabel: isPaid
          ? (sub?.plan.name ?? "Active")
          : isExpired
            ? "Expired"
            : "15-day Trial",
        isExpired,
        createdAt: org.createdAt.toISOString(),
      };
    })
  );

  return data({ organisations: rows, search });
}

export default function SuperadminOrganizationsRoute() {
  const { organisations } = useLoaderData<typeof loader>();
  const [searchParams] = useSearchParams();
  const search = searchParams.get("search") ?? "";

  return (
    <div className="min-w-0 space-y-6">
      <header className="flex flex-col gap-4 border-border border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs uppercase tracking-[0.16em]">
            Directory
          </p>
          <h2 className="font-semibold text-2xl tracking-tight">
            Organizations
          </h2>
          <p className="max-w-2xl text-muted-foreground text-sm">
            Superadmin directory of all workspaces. Open any organisation to
            manage its members, invites, and custom roles directly.
          </p>
        </div>
        <div className="w-full sm:w-64">
          <SearchBar action="/superadmin/organizations" status="idle" />
        </div>
      </header>

      <Card className="min-w-0 overflow-hidden shadow-none">
        <CardHeader className="border-border border-b pb-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 aria-hidden className="h-4 w-4" />
            All organisations ({organisations.length})
          </CardTitle>
          <CardDescription>
            {search
              ? `Filtered by "${search}"`
              : "Full cross-organisation management is restricted to Superadmin."}
          </CardDescription>
        </CardHeader>
        <CardContent className="min-w-0 pt-5">
          {organisations.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No organisations match your search.
            </p>
          ) : (
            <div className="overflow-hidden rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Organisation</TableHead>
                    <TableHead>Owner</TableHead>
                    <TableHead>Plan / Trial</TableHead>
                    <TableHead>Seats</TableHead>
                    <TableHead>Events</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {organisations.map((org) => (
                    <TableRow key={org.id}>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-medium">{org.name}</span>
                          <span className="text-muted-foreground text-xs">
                            {org.slug}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">
                        {org.ownerLabel}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            org.isExpired
                              ? "destructive"
                              : org.statusLabel === "15-day Trial"
                                ? "outline"
                                : "default"
                          }
                        >
                          {org.statusLabel}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm tabular-nums">
                        {org.memberCount + org.pendingInvites} / {org.maxSeats}
                      </TableCell>
                      <TableCell className="text-sm tabular-nums">
                        {org.eventsCount}
                      </TableCell>
                      <TableCell className="text-right">
                        <Link
                          className={buttonVariants({
                            size: "sm",
                            variant: "outline",
                          })}
                          to={`/organisation/${org.slug}/dashboard`}
                        >
                          Open workspace
                          <ExternalLink
                            aria-hidden
                            className="ml-1.5 h-3.5 w-3.5"
                          />
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
