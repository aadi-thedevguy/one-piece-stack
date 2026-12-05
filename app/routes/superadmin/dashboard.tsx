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
import { cn } from "~/lib/utils";
import { requireUserMiddleware } from "~/middleware.server";

export const middleware = [requireUserMiddleware];

const RANGE_OPTIONS = [
  { value: "7d", label: "7d", days: 7 },
  { value: "30d", label: "30d", days: 30 },
  { value: "90d", label: "90d", days: 90 },
  { value: "all", label: "All", days: null },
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
    <div className="space-y-8">
      <header className="flex flex-col gap-4 border-border border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs uppercase tracking-[0.16em]">
            Insights
          </p>
          <h2 className="font-semibold text-2xl tracking-tight">
            Product analytics
          </h2>
          <p className="max-w-xl text-muted-foreground text-sm">
            Signups, active users, and subscription proxies from User +
            Subscription data. Event tracking can be disabled in{" "}
            <Link
              className="underline underline-offset-2"
              to="/admin/dashboard"
            >
              admin settings
            </Link>
            .
          </p>
        </div>

        <fieldset className="m-0 inline-flex w-fit items-center rounded-md border border-border bg-background p-0.5">
          <legend className="sr-only">Date range</legend>
          {RANGE_OPTIONS.map((option) => {
            const nextParams = new URLSearchParams(searchParams);
            nextParams.set("range", option.value);
            const isActive = range === option.value;
            return (
              <Button
                asChild
                className={cn(
                  "h-8 rounded-sm px-3 text-xs shadow-none",
                  isActive ? "" : "text-muted-foreground"
                )}
                key={option.value}
                size="sm"
                variant={isActive ? "secondary" : "ghost"}
              >
                <Link to={`?${nextParams.toString()}`}>{option.label}</Link>
              </Button>
            );
          })}
        </fieldset>
      </header>

      <section
        aria-label="Key metrics"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
      >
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
        <MetricPill
          hint={range}
          icon={Activity}
          label="Tracked events"
          value={metrics.eventsInRange}
        />
      </section>

      <AnalyticsCharts
        eventBreakdown={eventBreakdown}
        planBreakdown={planBreakdown}
        signupSeries={signupSeries}
        subscriptionStatus={subscriptionStatus}
      />

      <Card className="shadow-none">
        <CardHeader className="border-border border-b pb-4">
          <CardTitle className="text-base">Recent events</CardTitle>
          <CardDescription>
            Latest product events. organisationId is optional for future org
            analytics.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-5">
          {recentEvents.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No events recorded for this range.
            </p>
          ) : (
            <div className="overflow-hidden rounded-md border border-border">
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
