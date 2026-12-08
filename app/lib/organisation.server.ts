import { createId } from "@paralleldrive/cuid2";
import { prisma } from "~/lib/db.server";
import {
  ORG_ROLE_ADMIN,
  ORG_ROLE_MEMBER,
  ORG_ROLE_OWNER,
} from "~/lib/organisation";

export const ORG_PERMISSION_ENTITIES = [
  "organisation",
  "member",
  "role",
  "invite",
] as const;

export const ORG_PERMISSION_ACTIONS = [
  "create",
  "read",
  "update",
  "delete",
] as const;

export type OrgPermissionString =
  `${(typeof ORG_PERMISSION_ACTIONS)[number]}:${(typeof ORG_PERMISSION_ENTITIES)[number]}`;

const SLUG_SANITIZE_REGEX = /[^a-z0-9]+/g;
const SLUG_TRIM_REGEX = /^-+|-+$/g;

export function slugifyOrganisationName(name: string) {
  return name
    .toLowerCase()
    .trim()
    .replace(SLUG_SANITIZE_REGEX, "-")
    .replace(SLUG_TRIM_REGEX, "")
    .slice(0, 48);
}

/** Active pending invites only — expired rows must not consume seats. */
export function activePendingInviteWhere(organisationId: string) {
  return {
    organisationId,
    status: "pending" as const,
    expiresAt: { gt: new Date() },
  };
}

export async function expireStaleOrganisationInvites(organisationId?: string) {
  return prisma.organisationInvite.updateMany({
    where: {
      status: "pending",
      expiresAt: { lte: new Date() },
      ...(organisationId ? { organisationId } : {}),
    },
    data: { status: "expired" },
  });
}

/**
 * Upserts org-scoped Permission rows onto the shared Permission table
 * (action/entity/access = any).
 */
export async function ensureOrganisationPermissions() {
  const permissionQueries = ORG_PERMISSION_ENTITIES.flatMap((entity) =>
    ORG_PERMISSION_ACTIONS.map((action) =>
      prisma.permission.upsert({
        where: {
          action_entity_access: { action, entity, access: "any" },
        },
        create: {
          action,
          entity,
          access: "any",
          description: `Organisation ${action} ${entity}`,
        },
        update: {},
        select: { id: true, action: true, entity: true, access: true },
      })
    )
  );
  return Promise.all(permissionQueries);
}

function permissionMatches(
  permission: { action: string; entity: string },
  action: string,
  entity: string
) {
  return permission.action === action && permission.entity === entity;
}

/**
 * Ensures global owner / org-admin / member Role rows exist and are wired to
 * org Permission rows. Safe to call repeatedly (signup, seed, org create).
 */
export async function ensureOrganisationRoles() {
  const permissions = await ensureOrganisationPermissions();
  const allPermissionIds = permissions.map((permission) => ({
    id: permission.id,
  }));

  const adminPermissionIds = permissions
    .filter(
      (permission) =>
        !(
          permissionMatches(permission, "delete", "organisation") ||
          permissionMatches(permission, "delete", "role")
        )
    )
    .map((permission) => ({ id: permission.id }));

  const memberPermissionIds = permissions
    .filter(
      (permission) =>
        permission.action === "read" &&
        (permission.entity === "organisation" || permission.entity === "member")
    )
    .map((permission) => ({ id: permission.id }));

  // Create with defaults; on update only refresh description so dashboard
  // permission toggles on these shared roles are never wiped by signup/create.
  const ensureRole = async ({
    name,
    description,
    permissionIds,
  }: {
    name: string;
    description: string;
    permissionIds: Array<{ id: string }>;
  }) => {
    const existing = await prisma.role.findUnique({
      where: { name },
      select: { id: true, name: true },
    });
    if (existing) {
      return prisma.role.update({
        where: { name },
        data: { description },
        select: { id: true, name: true },
      });
    }
    return prisma.role.create({
      data: {
        name,
        description,
        permissions: { connect: permissionIds },
      },
      select: { id: true, name: true },
    });
  };

  const [ownerRole, adminRole, memberRole] = await Promise.all([
    ensureRole({
      name: ORG_ROLE_OWNER,
      description: "Organisation owner with full control",
      permissionIds: allPermissionIds,
    }),
    ensureRole({
      name: ORG_ROLE_ADMIN,
      description: "Manage members, invites, and role permissions",
      permissionIds: adminPermissionIds,
    }),
    ensureRole({
      name: ORG_ROLE_MEMBER,
      description: "Standard organisation member",
      permissionIds: memberPermissionIds,
    }),
  ]);

  return { ownerRole, adminRole, memberRole };
}

export async function getOrganisationRoleByName(name: string) {
  return prisma.role.findUnique({
    where: { name },
    select: { id: true, name: true, description: true },
  });
}

export async function createOrganisationWithOwner({
  name,
  slug,
  supportEmail,
  ownerUserId,
  maxSeats = null,
  setAsPrimary = true,
}: {
  name: string;
  slug: string;
  supportEmail?: string | null;
  ownerUserId: string;
  maxSeats?: number | null;
  setAsPrimary?: boolean;
}) {
  const { ownerRole } = await ensureOrganisationRoles();

  const organisation = await prisma.$transaction(async (tx) => {
    const created = await tx.organisation.create({
      data: {
        name,
        slug,
        supportEmail: supportEmail || null,
        maxSeats,
        members: {
          create: {
            userId: ownerUserId,
            roleId: ownerRole.id,
          },
        },
      },
      select: { id: true, name: true, slug: true, maxSeats: true },
    });

    if (setAsPrimary) {
      await tx.user.updateMany({
        where: { id: ownerUserId, organisationId: null },
        data: { organisationId: created.id },
      });
    }

    return created;
  });

  return organisation;
}

/**
 * Every user must have a primary Organisation + OrganisationMember row.
 * Creates a personal workspace when missing (signup / seed).
 */
export async function ensureUserHasOrganisation(user: {
  id: string;
  email: string;
  username: string;
  name: string | null;
}) {
  const existing = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      organisationId: true,
      organisationMemberships: {
        select: { id: true, organisationId: true },
        take: 1,
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!existing) {
    throw new Error(`User ${user.id} not found`);
  }

  if (existing.organisationId) {
    const membership = await prisma.organisationMember.findUnique({
      where: {
        userId_organisationId: {
          userId: user.id,
          organisationId: existing.organisationId,
        },
      },
      select: { id: true },
    });
    if (membership) {
      return { organisationId: existing.organisationId };
    }
  }

  if (existing.organisationMemberships[0]) {
    const organisationId = existing.organisationMemberships[0].organisationId;
    await prisma.user.update({
      where: { id: user.id },
      data: { organisationId },
    });
    return { organisationId };
  }

  const displayName = user.name?.trim() || user.username;
  const baseSlug =
    slugifyOrganisationName(`${displayName}-workspace`) ||
    `user-${user.id.slice(0, 8)}`;

  let slug = baseSlug;
  for (let attempt = 0; attempt < 8; attempt++) {
    const conflict = await prisma.organisation.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (!conflict) break;
    slug = `${baseSlug}-${createId().slice(0, 6)}`;
  }

  const organisation = await createOrganisationWithOwner({
    name: `${displayName}'s Workspace`,
    slug,
    supportEmail: user.email,
    ownerUserId: user.id,
    setAsPrimary: true,
  });

  return { organisationId: organisation.id };
}

export function createOrganisationInviteToken() {
  return createId();
}

export function getOrganisationInviteExpiry(days = 7) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}
