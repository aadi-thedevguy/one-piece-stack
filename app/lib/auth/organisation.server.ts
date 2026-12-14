import { data } from "react-router";
import { userIsSuperadmin } from "~/lib/analytics.server";
import { requireUserId } from "~/lib/auth/auth.server";
import { prisma } from "~/lib/db.server";
import { ORG_ROLE_OWNER } from "~/lib/organisation";
import type { OrgPermissionString } from "~/lib/organisation.server";

export interface OrganisationMemberContext {
  isSuperadmin: boolean;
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
  } | null;
  organisation: {
    id: string;
    maxSeats: number | null;
    name: string;
    slug: string;
    supportEmail: string | null;
    trialEndsAt: Date | null;
  };
  userId: string;
}

function parseOrgPermissionString(permission: OrgPermissionString) {
  const parts = permission.split(":");
  const action = parts[0] ?? "";
  const entity = parts[1] ?? "";
  const access = parts[2] as "own" | "any" | undefined;
  return { action, entity, access };
}

export async function getOrganisationMembership(
  userId: string,
  organisationId: string
) {
  return prisma.organisationMember.findUnique({
    where: {
      userId_organisationId: {
        userId,
        organisationId,
      },
    },
    select: {
      id: true,
      roleId: true,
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

export async function getOwnedOrganisationForUser(userId: string) {
  const membership = await prisma.organisationMember.findUnique({
    where: { userId },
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
          trialEndsAt: true,
        },
      },
      role: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });

  if (!membership || membership.role.name !== ORG_ROLE_OWNER) {
    return null;
  }

  return membership;
}

export async function requireOrgMember(
  request: Request,
  organisationIdOrSlug: string
): Promise<OrganisationMemberContext> {
  const userId = await requireUserId(request);
  const organisation = await prisma.organisation.findFirst({
    where: {
      OR: [{ id: organisationIdOrSlug }, { slug: organisationIdOrSlug }],
    },
    select: {
      id: true,
      name: true,
      slug: true,
      supportEmail: true,
      maxSeats: true,
      trialEndsAt: true,
    },
  });

  if (!organisation) {
    throw data(
      {
        error: "Not Found",
        message: "Organisation not found",
      },
      { status: 404 }
    );
  }

  const [membership, isSuperadmin] = await Promise.all([
    getOrganisationMembership(userId, organisation.id),
    userIsSuperadmin(userId),
  ]);

  if (!(membership || isSuperadmin)) {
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
    isSuperadmin,
    organisation,
    membership: membership
      ? {
          id: membership.id,
          roleId: membership.roleId,
          role: membership.role,
        }
      : null,
  };
}

export function membershipHasOrgPermission(
  membership: OrganisationMemberContext["membership"],
  permission: OrgPermissionString
) {
  if (!membership) {
    return false;
  }
  const { action, entity, access } = parseOrgPermissionString(permission);
  return membership.role.permissions.some(
    (rolePermission) =>
      rolePermission.action === action &&
      rolePermission.entity === entity &&
      (access
        ? rolePermission.access === access
        : rolePermission.access === "any" || rolePermission.access === "own")
  );
}

export function contextHasOrgPermission(
  context: OrganisationMemberContext,
  permission: OrgPermissionString
) {
  if (context.isSuperadmin) {
    return true;
  }
  return membershipHasOrgPermission(context.membership, permission);
}

export async function requireOrgPermission(
  request: Request,
  organisationIdOrSlug: string,
  permission: OrgPermissionString
): Promise<OrganisationMemberContext> {
  const context = await requireOrgMember(request, organisationIdOrSlug);
  if (!contextHasOrgPermission(context, permission)) {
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

export async function getUserNotePermissions(userId: string) {
  const isSuperadmin = await userIsSuperadmin(userId);
  if (isSuperadmin) {
    return {
      isSuperadmin: true,
      organisationId: null,
      canCreate: true,
      canReadOwn: true,
      canReadAny: true,
      canUpdateOwn: true,
      canUpdateAny: true,
      canDeleteOwn: true,
      canDeleteAny: true,
    };
  }

  const membership = await prisma.organisationMember.findUnique({
    where: { userId },
    select: {
      organisationId: true,
      role: {
        select: {
          permissions: {
            where: { entity: "note" },
            select: { action: true, access: true },
          },
        },
      },
    },
  });

  const permissions = membership?.role.permissions ?? [];
  const has = (action: string, access: "own" | "any") =>
    permissions.some((p) => p.action === action && p.access === access);

  return {
    isSuperadmin: false,
    organisationId: membership?.organisationId ?? null,
    canCreate: has("create", "own") || has("create", "any"),
    canReadOwn: has("read", "own") || has("read", "any"),
    canReadAny: has("read", "any"),
    canUpdateOwn: has("update", "own") || has("update", "any"),
    canUpdateAny: has("update", "any"),
    canDeleteOwn: has("delete", "own") || has("delete", "any"),
    canDeleteAny: has("delete", "any"),
  };
}

export async function requireNotePermission(
  userId: string,
  action: "create" | "read" | "update" | "delete",
  noteOwnerId?: string
) {
  const perms = await getUserNotePermissions(userId);
  if (perms.isSuperadmin) {
    return perms;
  }

  const isOwn = noteOwnerId === undefined || noteOwnerId === userId;
  const allowedByAction = {
    create: perms.canCreate,
    read: isOwn ? perms.canReadOwn : perms.canReadAny,
    update: isOwn ? perms.canUpdateOwn : perms.canUpdateAny,
    delete: isOwn ? perms.canDeleteOwn : perms.canDeleteAny,
  } as const;

  if (!allowedByAction[action]) {
    const required = `${action}:note:${isOwn ? "own" : "any"}`;
    throw data(
      {
        error: "Unauthorized",
        requiredPermission: required,
        message: `Unauthorized: required note permission: ${required}`,
      },
      { status: 403 }
    );
  }

  if (!isOwn) {
    const sameOrganisation = perms.organisationId
      ? await prisma.organisationMember.findUnique({
          where: {
            userId_organisationId: {
              userId: noteOwnerId,
              organisationId: perms.organisationId,
            },
          },
          select: { id: true },
        })
      : null;

    if (!sameOrganisation) {
      throw data(
        {
          error: "Unauthorized",
          message: "Unauthorized: note belongs to another organisation",
        },
        { status: 403 }
      );
    }
  }

  return perms;
}
