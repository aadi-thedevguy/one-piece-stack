import { Building2 } from "lucide-react";
import { Link } from "react-router";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";

export default function SuperadminOrganizationsRoute() {
  return (
    <div className="space-y-6">
      <header className="space-y-1 border-border border-b pb-5">
        <p className="text-muted-foreground text-xs uppercase tracking-[0.16em]">
          Directory
        </p>
        <h2 className="font-semibold text-2xl tracking-tight">Organizations</h2>
        <p className="max-w-2xl text-muted-foreground text-sm">
          Superadmin org management will land here when the Organisation model
          ships. Events already accept an optional{" "}
          <code className="rounded border border-border bg-muted/50 px-1 py-0.5 text-xs">
            organisationId
          </code>{" "}
          for forward compatibility.
        </p>
      </header>

      <Card className="shadow-none">
        <CardHeader className="border-border border-b pb-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Building2 aria-hidden className="h-4 w-4" />
                Tenancy readiness
              </CardTitle>
              <CardDescription className="mt-1.5">
                Current analytics dataset is User + Subscription. Org RBAC is
                intentionally out of scope for this surface.
              </CardDescription>
            </div>
            <Badge variant="secondary">Planned</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          <ul className="space-y-2 text-muted-foreground text-sm">
            <li className="flex gap-2">
              <span className="text-foreground">•</span>
              Browse and search organizations once Organisation* models exist
            </li>
            <li className="flex gap-2">
              <span className="text-foreground">•</span>
              Join org metrics to product events via nullable organisationId
            </li>
            <li className="flex gap-2">
              <span className="text-foreground">•</span>
              Until then, manage accounts from Users and review Insights
            </li>
          </ul>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button asChild size="sm" variant="outline">
              <Link to="/admin/dashboard">Manage users</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link to="/superadmin/dashboard">View insights</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
