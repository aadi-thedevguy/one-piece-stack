import { invariantResponse } from "@epic-web/invariant";
import { Building2, ChartColumn, Settings2, Users } from "lucide-react";
import {
  data,
  Link,
  type LoaderFunctionArgs,
  NavLink,
  Outlet,
  redirect,
  useLoaderData,
} from "react-router";
import { Badge } from "~/components/ui/badge";
import { Separator } from "~/components/ui/separator";
import { userIdContext } from "~/context";
import { getAppSettings, userIsSuperadmin } from "~/lib/analytics.server";
import { cn } from "~/lib/utils";
import { requireUserMiddleware } from "~/middleware.server";

export const middleware = [requireUserMiddleware];

const NAV_ITEMS = [
  {
    to: "/superadmin/dashboard",
    label: "Insights",
    description: "Product analytics",
    icon: ChartColumn,
    end: true,
  },
  {
    to: "/admin/dashboard",
    label: "Users",
    description: "Accounts & bans",
    icon: Users,
    end: false,
  },
  {
    to: "/superadmin/organizations",
    label: "Organizations",
    description: "Tenancy readiness",
    icon: Building2,
    end: false,
  },
] as const;

export async function loader({ context }: LoaderFunctionArgs) {
  const userId = context.get(userIdContext) as string;
  invariantResponse(Boolean(userId), "Unauthorized", { status: 401 });

  const allowed = await userIsSuperadmin(userId);
  if (!allowed) {
    throw redirect("/");
  }

  const settings = await getAppSettings();
  return data({
    eventTrackingEnabled: settings.eventTrackingEnabled,
  });
}

export default function SuperadminLayout() {
  const { eventTrackingEnabled } = useLoaderData<typeof loader>();

  return (
    <div className="min-h-full bg-muted/20">
      <div className="mx-auto flex w-full max-w-7xl flex-col lg:flex-row">
        <aside className="border-border border-b bg-background lg:sticky lg:top-0 lg:min-h-[calc(100vh-8rem)] lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0">
          <div className="flex h-full flex-col px-4 py-6">
            <div className="mb-6 px-2">
              <p className="font-medium text-[11px] text-muted-foreground uppercase tracking-[0.18em]">
                Platform
              </p>
              <h1 className="mt-1 font-semibold text-lg tracking-tight">
                Superadmin
              </h1>
              <p className="mt-1 text-muted-foreground text-sm leading-snug">
                Manage users, organizations, and product insights.
              </p>
            </div>

            <nav aria-label="Superadmin" className="flex flex-col gap-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    className={({ isActive }) =>
                      cn(
                        "group flex items-start gap-3 rounded-md border border-transparent px-3 py-2.5 transition-colors",
                        isActive
                          ? "border-border bg-muted/60 text-foreground"
                          : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                      )
                    }
                    end={item.end}
                    key={item.to}
                    to={item.to}
                  >
                    <Icon
                      aria-hidden
                      className="mt-0.5 h-4 w-4 shrink-0 opacity-80"
                    />
                    <span className="min-w-0">
                      <span className="block font-medium text-sm leading-none">
                        {item.label}
                      </span>
                      <span className="mt-1 block text-muted-foreground text-xs">
                        {item.description}
                      </span>
                    </span>
                  </NavLink>
                );
              })}
            </nav>

            <div className="mt-6 lg:mt-auto lg:pt-8">
              <Separator className="mb-4 hidden lg:block" />
              <div className="rounded-md border border-border px-3 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Settings2
                      aria-hidden
                      className="h-3.5 w-3.5 text-muted-foreground"
                    />
                    <span className="font-medium text-xs">Event tracking</span>
                  </div>
                  <Badge
                    variant={eventTrackingEnabled ? "default" : "secondary"}
                  >
                    {eventTrackingEnabled ? "On" : "Off"}
                  </Badge>
                </div>
                <p className="mt-2 text-muted-foreground text-xs leading-relaxed">
                  Toggle from{" "}
                  <Link
                    className="underline underline-offset-2"
                    to="/admin/dashboard"
                  >
                    admin settings
                  </Link>
                  . Disclosed in privacy and terms.
                </p>
              </div>
            </div>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
