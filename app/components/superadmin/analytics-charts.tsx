import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "~/components/ui/chart";

const signupChartConfig = {
  signups: {
    label: "Signups",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig;

const statusChartConfig = {
  count: {
    label: "Subscriptions",
    color: "var(--chart-2)",
  },
} satisfies ChartConfig;

const planChartConfig = {
  count: {
    label: "Users",
    color: "var(--chart-3)",
  },
} satisfies ChartConfig;

const eventChartConfig = {
  count: {
    label: "Events",
    color: "var(--chart-4)",
  },
} satisfies ChartConfig;

const PIE_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

interface AnalyticsChartsProps {
  eventBreakdown: Array<{ type: string; count: number }>;
  planBreakdown: Array<{ plan: string; count: number }>;
  signupSeries: Array<{ date: string; signups: number }>;
  subscriptionStatus: Array<{ status: string; count: number }>;
}

export function AnalyticsCharts({
  signupSeries,
  subscriptionStatus,
  planBreakdown,
  eventBreakdown,
}: AnalyticsChartsProps) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
      <Card className="min-w-0 overflow-hidden shadow-none">
        <CardHeader className="border-border border-b pb-4">
          <CardTitle className="text-base">User signups</CardTitle>
          <CardDescription>
            New accounts over the selected range
          </CardDescription>
        </CardHeader>
        <CardContent className="min-w-0 pt-5">
          <ChartContainer
            className="aspect-auto h-65 w-full min-w-0"
            config={signupChartConfig}
          >
            <AreaChart accessibilityLayer data={signupSeries}>
              <CartesianGrid vertical={false} />
              <XAxis
                axisLine={false}
                dataKey="date"
                tickLine={false}
                tickMargin={8}
              />
              <YAxis
                allowDecimals={false}
                axisLine={false}
                tickLine={false}
                width={36}
              />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Area
                dataKey="signups"
                fill="var(--color-signups)"
                fillOpacity={0.2}
                stroke="var(--color-signups)"
                type="monotone"
              />
            </AreaChart>
          </ChartContainer>
        </CardContent>
      </Card>

      <Card className="min-w-0 overflow-hidden shadow-none">
        <CardHeader className="border-border border-b pb-4">
          <CardTitle className="text-base">Subscription status</CardTitle>
          <CardDescription>
            Breakdown by current subscription status
          </CardDescription>
        </CardHeader>
        <CardContent className="min-w-0 pt-5">
          <ChartContainer
            className="aspect-auto h-65 w-full min-w-0"
            config={statusChartConfig}
          >
            <PieChart>
              <ChartTooltip
                content={<ChartTooltipContent nameKey="status" />}
              />
              <Pie
                data={subscriptionStatus}
                dataKey="count"
                innerRadius={48}
                nameKey="status"
                strokeWidth={2}
              >
                {subscriptionStatus.map((entry, index) => (
                  <Cell
                    fill={PIE_COLORS[index % PIE_COLORS.length]}
                    key={entry.status}
                  />
                ))}
              </Pie>
              <Legend
                content={(props) => (
                  <ChartLegendContent
                    nameKey="status"
                    payload={
                      props.payload as Array<{
                        value?: string;
                        dataKey?: string | number;
                        color?: string;
                        type?: string;
                      }>
                    }
                  />
                )}
              />
            </PieChart>
          </ChartContainer>
        </CardContent>
      </Card>

      <Card className="min-w-0 overflow-hidden shadow-none">
        <CardHeader className="border-border border-b pb-4">
          <CardTitle className="text-base">Plan distribution</CardTitle>
          <CardDescription>
            Users by plan (includes unsubscribed)
          </CardDescription>
        </CardHeader>
        <CardContent className="min-w-0 pt-5">
          <ChartContainer
            className="aspect-auto h-65 w-full min-w-0"
            config={planChartConfig}
          >
            <BarChart accessibilityLayer data={planBreakdown}>
              <CartesianGrid vertical={false} />
              <XAxis
                axisLine={false}
                dataKey="plan"
                tickLine={false}
                tickMargin={8}
              />
              <YAxis
                allowDecimals={false}
                axisLine={false}
                tickLine={false}
                width={36}
              />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="count" fill="var(--color-count)" radius={6} />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>

      <Card className="min-w-0 overflow-hidden shadow-none">
        <CardHeader className="border-border border-b pb-4">
          <CardTitle className="text-base">Tracked events</CardTitle>
          <CardDescription>Event volume by type in range</CardDescription>
        </CardHeader>
        <CardContent className="min-w-0 pt-5">
          <ChartContainer
            className="aspect-auto h-65 w-full min-w-0"
            config={eventChartConfig}
          >
            <BarChart
              accessibilityLayer
              data={eventBreakdown}
              layout="vertical"
            >
              <CartesianGrid horizontal={false} />
              <XAxis allowDecimals={false} type="number" />
              <YAxis
                axisLine={false}
                dataKey="type"
                tickLine={false}
                type="category"
                width={96}
              />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="count" fill="var(--color-count)" radius={6} />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>
    </div>
  );
}
