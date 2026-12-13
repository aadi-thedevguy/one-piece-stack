import { Badge } from "~/components/ui/badge";
import {
  formatOrgRoleLabel,
  ORG_ROLE_ADMIN,
  ORG_ROLE_MEMBER,
  ORG_ROLE_OWNER,
} from "~/lib/organisation";
import { cn } from "~/lib/utils";

export function OrganisationRoleBadge({
  roleName,
  className,
}: {
  roleName: string;
  className?: string;
}) {
  const label = formatOrgRoleLabel(roleName);
  const variant =
    roleName === ORG_ROLE_OWNER
      ? "default"
      : roleName === ORG_ROLE_ADMIN
        ? "secondary"
        : "outline";

  return (
    <Badge
      className={cn(
        roleName === ORG_ROLE_MEMBER && "text-muted-foreground",
        className
      )}
      variant={variant}
    >
      {label}
    </Badge>
  );
}
