import { data } from "react-router";
import { requireUserId } from "~/lib/auth/auth.server";
import { prisma } from "~/lib/db.server";
import type { OrgPermissionString } from "~/lib/organisation.server";

export interface OrganisationMemberContext {
  membership: {
    id: string;
    role: {
      id: string;
      name: string;
      permissions: {
        access: string;
        action: string;
        entity: string;
        id: string;
      }[];
    };
    roleId: string;
  };
  organisation: {
    id: string;
    maxSeats: number | null;
    name: string;
    slug: string;
    supportEmail: string | null;
  };
  userId: string;
}

function parseOrgPermissionString(permission: OrgPermissionString) {
  const [action, entity] = permission.split(":") as [string, string];
  return { action, entity, access: "any" as const };
}

export async function getOrganisationMembership(
  userId: string,
  organisationIdOrSlug: string
) {
  return prisma.organisationMember.findFirst({
    where: {
      userId,
      organisation: {
        OR: [{ id: organisationIdOrSlug }, { slug: organisationIdOrSlug }],
      },
    },
    select: {
      id: true,
      roleId: true,
      organisation: {
        select: {
          id: true,
          name: true,
          slug: true,
          supportEmail: true,
          maxSeats: true,
        },
      },
      role: {
        select: {
          id: true,
          name: true,
          permissions: {
            select: {
              id: true,
              action: true,
              entity: true,
              access: true,
            },
          },
        },
      },
    },
  });
}

export async function requireOrgMember(
  request: Request,
  organisationIdOrSlug: string
): Promise<OrganisationMemberContext> {
  const userId = await requireUserId(request);
  const membership = await getOrganisationMembership(
    userId,
    organisationIdOrSlug
  );

  if (!membership) {
    throw data(
      {
        error: "Unauthorized",
        message: "Unauthorized: organisation membership required",
      },
      { status: 403 }
    );
  }

  return {
    userId,
    organisation: membership.organisation,
    membership: {
      id: membership.id,
      roleId: membership.roleId,
      role: membership.role,
    },
  };
}

export function membershipHasOrgPermission(
  membership: OrganisationMemberContext["membership"],
  permission: OrgPermissionString
) {
  const { action, entity, access } = parseOrgPermissionString(permission);
  return membership.role.permissions.some(
    (rolePermission) =>
      rolePermission.action === action &&
      rolePermission.entity === entity &&
      rolePermission.access === access
  );
}

export async function requireOrgPermission(
  request: Request,
  organisationIdOrSlug: string,
  permission: OrgPermissionString
): Promise<OrganisationMemberContext> {
  const context = await requireOrgMember(request, organisationIdOrSlug);
  if (!membershipHasOrgPermission(context.membership, permission)) {
    throw data(
      {
        error: "Unauthorized",
        requiredPermission: permission,
        message: `Unauthorized: required organisation permission: ${permission}`,
      },
      { status: 403 }
    );
  }
  return context;
}
