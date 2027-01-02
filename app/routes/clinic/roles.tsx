import { useLoaderData } from "react-router";
import { requireClinicPermission } from "~/lib/clinic.server";
import { prisma } from "~/lib/db.server";
import {
  formatOrgRoleLabel,
  ORG_CLINIC_ROLES,
  ORG_ROLE_MEMBER,
  ORG_ROLE_OWNER,
} from "~/lib/organisation";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/roles";

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

const CLINIC_ENTITIES = [
  "clinic",
  "doctor",
  "patient",
  "appointment",
  "waiver",
  "journey",
] as const;

export async function loader({ request }: Route.LoaderArgs) {
  const membership = await requireClinicPermission(request, "read:clinic:any");
  const roles = await prisma.role.findMany({
    where: {
      organisationId: membership.organisationId,
      name: { in: [ORG_ROLE_OWNER, ORG_ROLE_MEMBER, ...ORG_CLINIC_ROLES] },
    },
    include: {
      permissions: {
        where: { entity: { in: [...CLINIC_ENTITIES] }, access: "any" },
        select: { action: true, entity: true },
      },
    },
    orderBy: { name: "asc" },
  });

  return {
    currentRole: membership.roleName,
    roles: roles.map((role) => ({
      name: role.name,
      label: formatOrgRoleLabel(role.name),
      description: role.description,
      permissions: role.permissions
        .map((permission) => `${permission.action}:${permission.entity}`)
        .sort(),
    })),
  };
}

export const meta = () => [{ title: "Clinic roles — CareFlow" }];

export default function ClinicRolesRoute() {
  const loaderData = useLoaderData<typeof loader>();
  return (
    <main className="container mx-auto grid gap-6 py-10">
      <div>
        <p className="text-muted-foreground text-sm">CareFlow</p>
        <h1 className="font-bold text-3xl">Clinic roles</h1>
        <p className="mt-2 text-muted-foreground">
          Permissions come from the organisation role records. Your role is{" "}
          {formatOrgRoleLabel(loaderData.currentRole)}.
        </p>
      </div>
      <div className="grid gap-4">
        {loaderData.roles.map((role) => (
          <section className="rounded-xl border bg-card p-5" key={role.name}>
            <h2 className="font-semibold text-xl">{role.label}</h2>
            <p className="mt-1 text-muted-foreground text-sm">
              {role.description}
            </p>
            <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
              {role.permissions.map((permission) => (
                <li key={permission}>{permission}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
