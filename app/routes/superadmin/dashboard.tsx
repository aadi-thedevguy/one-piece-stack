import { invariantResponse } from "@epic-web/invariant";
import {
  Activity,
  CreditCard,
  DollarSign,
  UserCheck,
  Users,
} from "lucide-react";
import {
  data,
  Link,
  type LoaderFunctionArgs,
  redirect,
  useLoaderData,
  useSearchParams,
} from "react-router";
import { AnalyticsCharts } from "~/components/superadmin/analytics-charts";
import { MetricPill } from "~/components/superadmin/metric-pill";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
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
import { requireUserMiddleware } from "~/middleware.server";

export const middleware = [requireUserMiddleware];

const RANGE_OPTIONS = [
  { value: "7d", label: "Last 7 days", days: 7 },
  { value: "30d", label: "Last 30 days", days: 30 },
  { value: "90d", label: "Last 90 days", days: 90 },
  { value: "all", label: "All time", days: null },
] as const;

type RangeValue = (typeof RANGE_OPTIONS)[number]["value"];

function resolveRange(raw: string | null): {
  value: RangeValue;
  since: Date | null;
} {
  const match =
    RANGE_OPTIONS.find((option) => option.value === raw) ?? RANGE_OPTIONS[1];
  if (match.days === null) {
    return { value: match.value, since: null };
  }
  return {
    value: match.value,
    since: new Date(Date.now() - match.days * 24 * 60 * 60 * 1000),
  };
}

function formatDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

function buildSignupSeries(
  users: Array<{ createdAt: Date }>,
  since: Date | null,
  days: number | null
) {
  const buckets = new Map<string, number>();

  if (days !== null && since) {
    for (let i = 0; i < days; i++) {
      const day = new Date(since);
      day.setUTCDate(since.getUTCDate() + i);
      buckets.set(formatDay(day), 0);
    }
  }

  for (const user of users) {
    const key = formatDay(user.createdAt);
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, signups]) => ({ date, signups }));
}

function formatCurrencyCents(amount: number, currency = "USD") {
  return (amount / 100).toLocaleString("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  });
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
  const rangeOption = RANGE_OPTIONS.find((option) => option.value === range);
  const createdAtFilter = since ? { gte: since } : undefined;

  const [
    totalUsers,
    activeUsers,
    signupsInRange,
    subscriptions,
    plans,
    eventsInRange,
    recentEvents,
    signupUsers,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { active: true } }),
    prisma.user.count({
      where: createdAtFilter ? { createdAt: createdAtFilter } : undefined,
    }),
    prisma.subscription.findMany({
      select: {
        status: true,
        price: { select: { amount: true, currency: true, interval: true } },
        plan: { select: { name: true } },
      },
    }),
    prisma.plan.findMany({ select: { name: true } }),
    prisma.event.groupBy({
      by: ["type"],
      where: createdAtFilter ? { createdAt: createdAtFilter } : undefined,
      _count: { _all: true },
      orderBy: { _count: { type: "desc" } },
    }),
    prisma.event.findMany({
      where: createdAtFilter ? { createdAt: createdAtFilter } : undefined,
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        type: true,
        userId: true,
        organisationId: true,
        createdAt: true,
        metadata: true,
        user: { select: { email: true, username: true } },
      },
    }),
    prisma.user.findMany({
      where: createdAtFilter ? { createdAt: createdAtFilter } : undefined,
      select: { createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const subscriptionStatusMap = new Map<string, number>();
  const planCountMap = new Map<string, number>(
    plans.map((plan) => [plan.name, 0])
  );
  planCountMap.set("None", 0);

  let activeSubscriptions = 0;
  let mrrCents = 0;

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
      mrrCents +=
        subscription.price.interval.toLowerCase() === "year"
          ? Math.round(amount / 12)
          : amount;
    }
  }

  const usersWithoutSubscription = totalUsers - subscriptions.length;
  planCountMap.set(
    "None",
    Math.max(0, (planCountMap.get("None") ?? 0) + usersWithoutSubscription)
  );

  return data({
    range,
    metrics: {
      totalUsers,
      activeUsers,
      signupsInRange,
      activeSubscriptions,
      mrrProxy: formatCurrencyCents(mrrCents),
      eventsInRange: eventsInRange.reduce(
        (sum, row) => sum + row._count._all,
        0
      ),
    },
    signupSeries: buildSignupSeries(
      signupUsers,
      since,
      rangeOption?.days ?? null
    ),
    subscriptionStatus: [...subscriptionStatusMap.entries()].map(
      ([status, count]) => ({ status, count })
    ),
    planBreakdown: [...planCountMap.entries()].map(([plan, count]) => ({
      plan,
      count,
    })),
    eventBreakdown: eventsInRange.map((row) => ({
      type: row.type,
      count: row._count._all,
    })),
    recentEvents,
  });
}

export default function SuperadminDashboardRoute() {
  const {
    range,
    metrics,
    signupSeries,
    subscriptionStatus,
    planBreakdown,
    eventBreakdown,
    recentEvents,
  } = useLoaderData<typeof loader>();
  const [searchParams] = useSearchParams();

  return (
    <div className="container mx-auto space-y-8 py-10">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-muted-foreground text-sm uppercase tracking-[0.2em]">
            Superadmin
          </p>
          <h1 className="font-bold text-3xl tracking-tight">
            Analytics dashboard
          </h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Platform metrics across signed-up users and subscriptions. Event
            tracking can be disabled from the{" "}
            <Link
              className="underline underline-offset-4"
              to="/admin/dashboard"
            >
              admin dashboard
            </Link>
            .
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {RANGE_OPTIONS.map((option) => {
            const nextParams = new URLSearchParams(searchParams);
            nextParams.set("range", option.value);
            const isActive = range === option.value;
            return (
              <Button
                asChild
                key={option.value}
                size="sm"
                variant={isActive ? "default" : "outline"}
              >
                <Link to={`?${nextParams.toString()}`}>{option.label}</Link>
              </Button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <MetricPill
          icon={Users}
          label="Total users"
          value={metrics.totalUsers}
        />
        <MetricPill
          hint="active"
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
          label="Active subs"
          value={metrics.activeSubscriptions}
        />
        <MetricPill
          hint="proxy"
          icon={DollarSign}
          label="MRR proxy"
          value={metrics.mrrProxy}
        />
        <MetricPill
          icon={Activity}
          label="Events in range"
          value={metrics.eventsInRange}
        />
      </div>

      <AnalyticsCharts
        eventBreakdown={eventBreakdown}
        planBreakdown={planBreakdown}
        signupSeries={signupSeries}
        subscriptionStatus={subscriptionStatus}
      />

      <Card>
        <CardHeader>
          <CardTitle>Recent events</CardTitle>
          <CardDescription>
            Latest tracked product events. organisationId is optional for future
            org analytics.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {recentEvents.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No events recorded for this range.
            </p>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Type</TableHead>
                    <TableHead>User</TableHead>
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
                      <TableCell className="text-muted-foreground text-sm">
                        {event.organisationId ?? "—"}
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
