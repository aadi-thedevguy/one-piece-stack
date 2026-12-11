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
    .slice(0, 48)
    .replace(SLUG_TRIM_REGEX, "");
}

/** Active pending invites only — expired rows must not consume seats. */
export function activePendingInviteWhere(organisationId: string) {
  return {
    organisationId,
    status: "pending" as const,
    expiresAt: { gt: new Date() },
  };
}

export async function expireStaleOrganisationInvites(
  organisationId?: string,
  db: Pick<typeof prisma, "organisationInvite"> = prisma
) {
  return db.organisationInvite.updateMany({
    where: {
      status: "pending",
      expiresAt: { lte: new Date() },
      ...(organisationId ? { organisationId } : {}),
    },
    data: { status: "expired", pendingEmail: null },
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

async function createOrganisationRolesInTx(
  tx: Pick<typeof prisma, "role">,
  organisationId: string,
  permissions: Array<{ id: string; action: string; entity: string }>
) {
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

  const roleSpecs = [
    {
      name: ORG_ROLE_OWNER,
      description: "Organisation owner with full control",
      permissionIds: allPermissionIds,
    },
    {
      name: ORG_ROLE_ADMIN,
      description: "Manage members, invites, and role permissions",
      permissionIds: adminPermissionIds,
    },
    {
      name: ORG_ROLE_MEMBER,
      description: "Standard organisation member",
      permissionIds: memberPermissionIds,
    },
  ];

  // Create with defaults if missing; never overwrite permissions on existing
  // tenant roles so dashboard toggles are preserved.
  const ensureRole = async ({
    name,
    description,
    permissionIds,
  }: {
    name: string;
    description: string;
    permissionIds: Array<{ id: string }>;
  }) => {
    const existing = await tx.role.findUnique({
      where: { scope_name: { scope: organisationId, name } },
      select: { id: true, name: true },
    });
    if (existing) {
      return existing;
    }
    return tx.role.create({
      data: {
        scope: organisationId,
        organisationId,
        name,
        description,
        permissions: { connect: permissionIds },
      },
      select: { id: true, name: true },
    });
  };

  const [ownerRole, adminRole, memberRole] = await Promise.all(
    roleSpecs.map(ensureRole)
  );

  return { ownerRole, adminRole, memberRole };
}

/**
 * Ensures tenant-scoped owner / org-admin / member Role rows exist
 * for the given organisation without modifying existing permission links.
 */
export async function ensureOrganisationRolesForOrganisation(
  organisationId: string
) {
  const permissions = await ensureOrganisationPermissions();
  return createOrganisationRolesInTx(prisma, organisationId, permissions);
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
  const permissions = await ensureOrganisationPermissions();

  const organisation = await prisma.$transaction(async (tx) => {
    const created = await tx.organisation.create({
      data: {
        name,
        slug,
        supportEmail: supportEmail || null,
        maxSeats,
      },
      select: { id: true, name: true, slug: true, maxSeats: true },
    });

    const { ownerRole } = await createOrganisationRolesInTx(
      tx,
      created.id,
      permissions
    );

    await tx.organisationMember.create({
      data: {
        userId: ownerUserId,
        organisationId: created.id,
        roleId: ownerRole.id,
      },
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
