import { invariantResponse } from "@epic-web/invariant";
import {
  Activity,
  Building2,
  CreditCard,
  DollarSign,
  UserCheck,
  Users,
} from "lucide-react";
import {
  type ActionFunctionArgs,
  data,
  Form,
  Link,
  type LoaderFunctionArgs,
  redirect,
  useLoaderData,
  useSearchParams,
} from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { AnalyticsCharts } from "~/components/superadmin/analytics-charts";
import { MetricPill } from "~/components/superadmin/metric-pill";
import { Badge } from "~/components/ui/badge";
import { Button, buttonVariants } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { userIdContext } from "~/context";
import {
  getAppSettings,
  setEventTrackingEnabled,
  userIsSuperadmin,
} from "~/lib/analytics.server";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import { formatOrgRoleLabel, ORG_ROLE_OWNER } from "~/lib/organisation";
import { redirectWithToast } from "~/lib/toast.server";
import { cn, getReferrerRoute } from "~/lib/utils";
import { requireUserMiddleware } from "~/middleware.server";

export const middleware = [requireUserMiddleware];

const RANGE_OPTIONS = [
  { value: "7d", label: "7d", days: 7 },
  { value: "30d", label: "30d", days: 30 },
  { value: "90d", label: "90d", days: 90 },
  { value: "all", label: "All", days: null },
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

function getSignupDailyRows(since: Date | null, selectedOrgId: string) {
  if (since) {
    return selectedOrgId === "all"
      ? prisma.$queryRaw<Array<{ date: string; signups: bigint }>>`
          SELECT to_char(date_trunc('day', "createdAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS date,
                 COUNT(*)::bigint AS signups
          FROM "User"
          WHERE "createdAt" >= ${since}
          GROUP BY 1
          ORDER BY 1
        `
      : prisma.$queryRaw<Array<{ date: string; signups: bigint }>>`
          SELECT to_char(date_trunc('day', u."createdAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS date,
                 COUNT(*)::bigint AS signups
          FROM "User" u
          INNER JOIN "OrganisationMember" om ON om."userId" = u."id"
          WHERE u."createdAt" >= ${since} AND om."organisationId" = ${selectedOrgId}
          GROUP BY 1
          ORDER BY 1
        `;
  }

  return selectedOrgId === "all"
    ? prisma.$queryRaw<Array<{ date: string; signups: bigint }>>`
        SELECT to_char(date_trunc('day', "createdAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS date,
               COUNT(*)::bigint AS signups
        FROM "User"
        GROUP BY 1
        ORDER BY 1
      `
    : prisma.$queryRaw<Array<{ date: string; signups: bigint }>>`
        SELECT to_char(date_trunc('day', u."createdAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS date,
               COUNT(*)::bigint AS signups
        FROM "User" u
        INNER JOIN "OrganisationMember" om ON om."userId" = u."id"
        WHERE om."organisationId" = ${selectedOrgId}
        GROUP BY 1
        ORDER BY 1
      `;
}

function summarizeSubscriptions(
  subscriptions: Array<{
    status: string;
    price: { amount: number; currency: string; interval: string };
    plan: { name: string };
  }>,
  plans: Array<{ name: string }>,
  totalUsers: number
) {
  const subscriptionStatusMap = new Map<string, number>();
  const planCountMap = new Map<string, number>(
    plans.map((plan) => [plan.name, 0])
  );
  planCountMap.set("None", 0);

  let activeSubscriptions = 0;
  const mrrByCurrency = new Map<string, number>();

  for (const subscription of subscriptions) {
    subscriptionStatusMap.set(
      subscription.status,
      (subscriptionStatusMap.get(subscription.status) ?? 0) + 1
    );
    planCountMap.set(
      subscription.plan.name,
      (planCountMap.get(subscription.plan.name) ?? 0) + 1
    );

    if (subscription.status === "active") {
      activeSubscriptions += 1;
      const amount = subscription.price.amount;
      const monthlyAmount =
        subscription.price.interval.toLowerCase() === "year"
          ? Math.round(amount / 12)
          : amount;
      const currency = subscription.price.currency || "USD";
      mrrByCurrency.set(
        currency,
        (mrrByCurrency.get(currency) ?? 0) + monthlyAmount
      );
    }
  }

  const usersWithoutSubscription = totalUsers - subscriptions.length;
  planCountMap.set(
    "None",
    Math.max(0, (planCountMap.get("None") ?? 0) + usersWithoutSubscription)
  );

  return {
    activeSubscriptions,
    mrrProxy: formatMrrByCurrency(mrrByCurrency),
    subscriptionStatus: [...subscriptionStatusMap.entries()].map(
      ([status, count]) => ({ status, count })
    ),
    planBreakdown: [...planCountMap.entries()].map(([plan, count]) => ({
      plan,
      count,
    })),
  };
}

function buildOrganisationBreakdown(
  organisations: Array<{
    id: string;
    name: string;
    slug: string;
    maxSeats: number | null;
    trialEndsAt: Date | null;
    _count: { members: number };
    members: Array<{
      user: {
        email: string;
        subscription: {
          status: string;
          currentPeriodEnd: Date;
          plan: { name: string };
        } | null;
      };
    }>;
  }>,
  eventsByOrganisation: Array<{
    organisationId: string | null;
    type: string;
    _count: { _all: number };
  }>
) {
  const orgEventStats = new Map<
    string,
    { total: number; topType: string | null; topCount: number }
  >();
  for (const row of eventsByOrganisation) {
    if (!row.organisationId) {
      continue;
    }
    const current = orgEventStats.get(row.organisationId) ?? {
      total: 0,
      topType: null,
      topCount: 0,
    };
    const count = row._count._all;
    current.total += count;
    if (count > current.topCount) {
      current.topCount = count;
      current.topType = row.type;
    }
    orgEventStats.set(row.organisationId, current);
  }

  const now = new Date();
  return organisations.map((org) => {
    const owner = org.members[0]?.user;
    const sub = owner?.subscription;
    const isPaid = Boolean(
      sub &&
        (sub.status === "active" || sub.status === "trialing") &&
        sub.currentPeriodEnd > now
    );
    const isExpired =
      !isPaid && org.trialEndsAt !== null && org.trialEndsAt <= now;
    const planLabel = isPaid
      ? (sub?.plan.name ?? "Paid")
      : isExpired
        ? "Expired"
        : "Free Trial";
    const stats = orgEventStats.get(org.id) ?? {
      total: 0,
      topType: null,
      topCount: 0,
    };

    return {
      id: org.id,
      name: org.name,
      slug: org.slug,
      ownerEmail: owner?.email ?? "—",
      memberCount: org._count.members,
      maxSeats: org.maxSeats ?? 3,
      planLabel,
      eventsCount: stats.total,
      topEventType: stats.topType,
    };
  });
}

function resolveRange(raw: string | null) {
  const option =
    RANGE_OPTIONS.find((item) => item.value === raw) ?? RANGE_OPTIONS[1];
  if (option.days === null) {
    return { value: option.value, since: null as Date | null };
  }
  const since = new Date(Date.now() - option.days * DAY_MS);
  since.setUTCHours(0, 0, 0, 0);
  return { value: option.value, since };
}

function buildSignupSeries(
  rows: Array<{ date: string; signups: number }>,
  since: Date | null,
  days: number | null
) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    counts.set(row.date, row.signups);
  }

  if (since && days !== null) {
    const series: Array<{ date: string; signups: number }> = [];
    for (let index = 0; index <= days; index++) {
      const date = new Date(since.getTime() + index * DAY_MS);
      const isoKey = date.toISOString().slice(0, 10);
      series.push({
        date: isoKey.slice(5),
        signups: counts.get(isoKey) ?? 0,
      });
    }
    return series;
  }

  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([isoDate, signups]) => ({
      date: isoDate.slice(5),
      signups,
    }));
}

function formatCurrencyCents(cents: number, currency: string) {
  try {
    return (cents / 100).toLocaleString("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    });
  } catch {
    return `${currency} ${(cents / 100).toFixed(0)}`;
  }
}

function formatMrrByCurrency(mrrByCurrency: Map<string, number>) {
  if (mrrByCurrency.size === 0) {
    return formatCurrencyCents(0, "USD");
  }
  return [...mrrByCurrency.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, amount]) => formatCurrencyCents(amount, currency))
    .join(" · ");
}

export async function action({ request, context }: ActionFunctionArgs) {
  const userId = context.get(userIdContext) as string;
  invariantResponse(Boolean(userId), "Unauthorized", { status: 401 });

  const allowed = await userIsSuperadmin(userId);
  invariantResponse(allowed, "Forbidden", { status: 403 });

  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  const intent = formData.get("intent");
  const returnTo = getReferrerRoute(request, "/superadmin/dashboard");

  if (intent === "toggle-event-tracking") {
    const enabled = formData.get("enabled") === "true";
    await setEventTrackingEnabled(enabled);
    return redirectWithToast(returnTo, {
      type: "success",
      title: enabled ? "Event tracking enabled" : "Event tracking disabled",
      description: enabled
        ? "Product analytics events will be recorded."
        : "trackEvent calls will no-op until re-enabled.",
    });
  }

  return redirect(returnTo);
}

export async function loader({ request, context }: LoaderFunctionArgs) {
  const userId = context.get(userIdContext) as string;
  invariantResponse(Boolean(userId), "Unauthorized", { status: 401 });

  const allowed = await userIsSuperadmin(userId);
  if (!allowed) {
    throw redirect("/");
  }

  const url = new URL(request.url);
  const { value: range, since } = resolveRange(url.searchParams.get("range"));
  const selectedOrgId = url.searchParams.get("org") || "all";
  const rangeOption = RANGE_OPTIONS.find((option) => option.value === range);

  const eventWhere = {
    ...(since ? { createdAt: { gte: since } } : {}),
    ...(selectedOrgId === "all" ? {} : { organisationId: selectedOrgId }),
  };

  const userOrgFilter =
    selectedOrgId === "all"
      ? {}
      : {
          organisationMemberships: { some: { organisationId: selectedOrgId } },
        };

  const [
    settings,
    organisations,
    totalUsers,
    activeUsers,
    signupsInRange,
    subscriptions,
    plans,
    eventsByType,
    eventsByOrganisation,
    recentEvents,
    signupDailyRows,
  ] = await Promise.all([
    getAppSettings(),
    prisma.organisation.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        slug: true,
        maxSeats: true,
        trialEndsAt: true,
        _count: { select: { members: true } },
        members: {
          where: { role: { name: ORG_ROLE_OWNER } },
          take: 1,
          select: {
            user: {
              select: {
                email: true,
                subscription: {
                  select: {
                    status: true,
                    currentPeriodEnd: true,
                    plan: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.user.count({ where: userOrgFilter }),
    prisma.user.count({ where: { active: true, ...userOrgFilter } }),
    prisma.user.count({
      where: {
        ...userOrgFilter,
        ...(since ? { createdAt: { gte: since } } : {}),
      },
    }),
    prisma.subscription.findMany({
      where:
        selectedOrgId === "all"
          ? undefined
          : {
              user: {
                organisationMemberships: {
                  some: { organisationId: selectedOrgId },
                },
              },
            },
      select: {
        status: true,
        price: { select: { amount: true, currency: true, interval: true } },
        plan: { select: { name: true } },
      },
    }),
    prisma.plan.findMany({ select: { name: true } }),
    prisma.event.groupBy({
      by: ["type"],
      where: eventWhere,
      _count: { _all: true },
      orderBy: { _count: { type: "desc" } },
    }),
    prisma.event.groupBy({
      by: ["organisationId", "type"],
      where: since ? { createdAt: { gte: since } } : undefined,
      _count: { _all: true },
    }),
    prisma.event.findMany({
      where: eventWhere,
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        type: true,
        userId: true,
        userRole: true,
        organisationId: true,
        createdAt: true,
        metadata: true,
        user: { select: { email: true, username: true } },
        organisation: { select: { id: true, name: true, slug: true } },
      },
    }),
    getSignupDailyRows(since, selectedOrgId),
  ]);

  const { activeSubscriptions, mrrProxy, subscriptionStatus, planBreakdown } =
    summarizeSubscriptions(subscriptions, plans, totalUsers);

  const organisationBreakdown = buildOrganisationBreakdown(
    organisations,
    eventsByOrganisation
  );

  return data({
    range,
    selectedOrgId,
    eventTrackingEnabled: settings.eventTrackingEnabled,
    organisations: organisations.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
    })),
    organisationBreakdown,
    metrics: {
      totalUsers,
      activeUsers,
      totalOrganisations: organisations.length,
      signupsInRange,
      activeSubscriptions,
      mrrProxy,
      eventsInRange: eventsByType.reduce(
        (sum, row) => sum + row._count._all,
        0
      ),
    },
    signupSeries: buildSignupSeries(
      signupDailyRows.map((row) => ({
        date: row.date,
        signups: Number(row.signups),
      })),
      since,
      rangeOption?.days ?? null
    ),
    subscriptionStatus,
    planBreakdown,
    eventBreakdown: eventsByType.map((row) => ({
      type: row.type,
      count: row._count._all,
    })),
    recentEvents,
  });
}

export default function SuperadminDashboardRoute() {
  const {
    range,
    selectedOrgId,
    eventTrackingEnabled,
    organisations,
    organisationBreakdown,
    metrics,
    signupSeries,
    subscriptionStatus,
    planBreakdown,
    eventBreakdown,
    recentEvents,
  } = useLoaderData<typeof loader>();
  const [searchParams, setSearchParams] = useSearchParams();

  return (
    <div className="min-w-0 space-y-8">
      <header className="flex flex-col gap-4 border-border border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs uppercase tracking-[0.16em]">
            Insights
          </p>
          <h2 className="font-semibold text-2xl tracking-tight">
            Product & Organisation Analytics
          </h2>
          <p className="max-w-xl text-muted-foreground text-sm">
            Platform signups, subscriptions, and event journeys grouped by
            organisation and actor role.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Select
            onValueChange={(value) => {
              const nextParams = new URLSearchParams(searchParams);
              nextParams.set("org", value);
              setSearchParams(nextParams);
            }}
            value={selectedOrgId}
          >
            <SelectTrigger aria-label="Filter by organisation" size="sm">
              <SelectValue placeholder="All organisations" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All organisations</SelectItem>
                {organisations.map((org) => (
                  <SelectItem key={org.id} value={org.id}>
                    {org.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          <fieldset className="m-0 inline-flex w-fit items-center rounded-md border border-border bg-background p-0.5">
            <legend className="sr-only">Date range</legend>
            {RANGE_OPTIONS.map((option) => {
              const nextParams = new URLSearchParams(searchParams);
              nextParams.set("range", option.value);
              const isActive = range === option.value;
              return (
                <Link
                  className={cn(
                    buttonVariants({
                      size: "sm",
                      variant: isActive ? "secondary" : "ghost",
                    }),
                    "h-8 rounded-sm px-3 text-xs shadow-none",
                    isActive ? "" : "text-muted-foreground"
                  )}
                  key={option.value}
                  to={`?${nextParams.toString()}`}
                >
                  {option.label}
                </Link>
              );
            })}
          </fieldset>
        </div>
      </header>

      <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-medium text-sm">Global event tracking</p>
          <p className="text-muted-foreground text-xs">
            Controlled exclusively by Superadmin. Disables first-party{" "}
            <code>trackEvent</code> persistence when turned off.
          </p>
        </div>
        <Form className="flex items-center gap-3" method="POST">
          <AuthenticityTokenInput />
          <input name="intent" type="hidden" value="toggle-event-tracking" />
          <input
            name="enabled"
            type="hidden"
            value={eventTrackingEnabled ? "false" : "true"}
          />
          <Badge variant={eventTrackingEnabled ? "default" : "secondary"}>
            {eventTrackingEnabled ? "Enabled" : "Disabled"}
          </Badge>
          <Button size="sm" type="submit" variant="outline">
            {eventTrackingEnabled ? "Disable tracking" : "Enable tracking"}
          </Button>
        </Form>
      </div>

      <section
        aria-label="Key metrics"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
      >
        <MetricPill
          icon={Building2}
          label="Organisations"
          value={metrics.totalOrganisations}
        />
        <MetricPill
          icon={Users}
          label="Total users"
          value={metrics.totalUsers}
        />
        <MetricPill
          hint="currently active"
          icon={UserCheck}
          label="Active users"
          value={metrics.activeUsers}
        />
        <MetricPill
          hint={range}
          icon={Activity}
          label="Signups in range"
          value={metrics.signupsInRange}
        />
        <MetricPill
          icon={CreditCard}
          label="Active subscriptions"
          value={metrics.activeSubscriptions}
        />
        <MetricPill
          hint="normalized /mo"
          icon={DollarSign}
          label="MRR proxy"
          value={metrics.mrrProxy}
        />
      </section>

      <AnalyticsCharts
        eventBreakdown={eventBreakdown}
        planBreakdown={planBreakdown}
        signupSeries={signupSeries}
        subscriptionStatus={subscriptionStatus}
      />

      <Card className="min-w-0 overflow-hidden shadow-none">
        <CardHeader className="border-border border-b pb-4">
          <CardTitle className="text-base">
            Grouped by organisation ({range})
          </CardTitle>
          <CardDescription>
            Seats, billing state, and event activity per organisation. Click an
            organisation to filter or manage it directly.
          </CardDescription>
        </CardHeader>
        <CardContent className="min-w-0 pt-5">
          {organisationBreakdown.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No organisations created yet.
            </p>
          ) : (
            <div className="overflow-hidden rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Organisation</TableHead>
                    <TableHead>Owner</TableHead>
                    <TableHead>Plan</TableHead>
                    <TableHead>Seats</TableHead>
                    <TableHead>Events ({range})</TableHead>
                    <TableHead>Top event</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {organisationBreakdown.map((org) => (
                    <TableRow key={org.id}>
                      <TableCell className="font-medium">
                        <Link
                          className="underline-offset-4 hover:underline"
                          to={`?range=${range}&org=${org.id}`}
                        >
                          {org.name}
                        </Link>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        {org.ownerEmail}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            org.planLabel === "Expired"
                              ? "destructive"
                              : org.planLabel === "Free Trial"
                                ? "outline"
                                : "default"
                          }
                        >
                          {org.planLabel}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm tabular-nums">
                        {org.memberCount} / {org.maxSeats}
                      </TableCell>
                      <TableCell className="text-sm tabular-nums">
                        {org.eventsCount}
                      </TableCell>
                      <TableCell>
                        {org.topEventType ? (
                          <Badge variant="secondary">{org.topEventType}</Badge>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Link
                          className={buttonVariants({
                            size: "sm",
                            variant: "outline",
                          })}
                          to={`/organisation/${org.slug}/dashboard`}
                        >
                          Manage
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

      <Card className="min-w-0 overflow-hidden shadow-none">
        <CardHeader className="border-border border-b pb-4">
          <CardTitle className="text-base">
            Recent user journey events
          </CardTitle>
          <CardDescription>
            Every recorded action captures the user, their role, and their
            organisation.
          </CardDescription>
        </CardHeader>
        <CardContent className="min-w-0 pt-5">
          {recentEvents.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No events recorded for this filter.
            </p>
          ) : (
            <div className="overflow-hidden rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Event</TableHead>
                    <TableHead>User</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Organisation</TableHead>
                    <TableHead>When</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentEvents.map((event) => (
                    <TableRow key={event.id}>
                      <TableCell>
                        <Badge variant="secondary">{event.type}</Badge>
                      </TableCell>
                      <TableCell className="text-sm">
                        {event.user?.email ?? event.userId ?? "—"}
                      </TableCell>
                      <TableCell>
                        {event.userRole ? (
                          <Badge variant="outline">
                            {event.userRole === "superadmin"
                              ? "Superadmin"
                              : formatOrgRoleLabel(event.userRole)}
                          </Badge>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-sm">
                        {event.organisation ? (
                          <Link
                            className="underline underline-offset-4 hover:underline"
                            to={`/organisation/${event.organisation.slug}/dashboard`}
                          >
                            {event.organisation.name}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm tabular-nums">
                        {new Date(event.createdAt).toLocaleString()}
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
