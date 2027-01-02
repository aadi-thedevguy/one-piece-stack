import { createId } from "@paralleldrive/cuid2";
import { PLANS, PRICING_PLANS } from "~/constants/index";
import { getDefaultTrialEndDate } from "~/lib/billing.server";
import { prisma } from "~/lib/db.server";
import {
  ORG_CLINIC_ROLES,
  ORG_ROLE_COMPOUNDER,
  ORG_ROLE_JUNIOR_DOCTOR,
  ORG_ROLE_MEMBER,
  ORG_ROLE_OWNER,
  ORG_ROLE_RECEPTIONIST,
  ORG_ROLE_SENIOR_DOCTOR,
} from "~/lib/organisation";

export const ORG_ADMIN_ENTITIES = [
  "organisation",
  "member",
  "role",
  "invite",
  "api_token",
] as const;

export const ORG_NOTE_ENTITY = "note" as const;

export const ORG_CLINIC_ENTITIES = [
  "clinic",
  "doctor",
  "patient",
  "appointment",
  "waiver",
  "journey",
] as const;

const CLINIC_ROLE_PERMISSION_KEYS = {
  [ORG_ROLE_RECEPTIONIST]: [
    "read:clinic",
    "read:doctor",
    "read:patient",
    "create:patient",
    "update:patient",
    "read:appointment",
    "create:appointment",
    "read:waiver",
    "read:journey",
    "update:journey",
  ],
  [ORG_ROLE_COMPOUNDER]: [
    "read:clinic",
    "read:doctor",
    "read:patient",
    "update:patient",
    "read:appointment",
    "read:waiver",
    "read:journey",
    "update:journey",
  ],
  [ORG_ROLE_JUNIOR_DOCTOR]: [
    "read:clinic",
    "read:doctor",
    "read:patient",
    "read:appointment",
    "update:appointment",
    "read:waiver",
    "create:waiver",
    "read:journey",
    "update:journey",
  ],
  [ORG_ROLE_SENIOR_DOCTOR]: [
    "read:clinic",
    "read:doctor",
    "create:doctor",
    "update:doctor",
    "read:patient",
    "create:patient",
    "update:patient",
    "read:appointment",
    "create:appointment",
    "update:appointment",
    "read:waiver",
    "create:waiver",
    "update:waiver",
    "read:journey",
    "update:journey",
  ],
} as const;

const CLINIC_ROLE_DESCRIPTIONS = {
  [ORG_ROLE_RECEPTIONIST]:
    "Front desk: import and update patients, book appointments, view waivers",
  [ORG_ROLE_COMPOUNDER]:
    "Dispensing support: view visits and update patient records",
  [ORG_ROLE_JUNIOR_DOCTOR]:
    "Sees patients, completes visits, and sends waivers for signature",
  [ORG_ROLE_SENIOR_DOCTOR]:
    "Books visits, manages doctors and patients, edits the waiver template",
} as const;

export const ORG_PERMISSION_ENTITIES = [
  ...ORG_ADMIN_ENTITIES,
  ORG_NOTE_ENTITY,
  ...ORG_CLINIC_ENTITIES,
] as const;

export const ORG_PERMISSION_ACTIONS = [
  "create",
  "read",
  "update",
  "delete",
] as const;

export type OrgPermissionString =
  | `${(typeof ORG_PERMISSION_ACTIONS)[number]}:${(typeof ORG_PERMISSION_ENTITIES)[number]}`
  | `${(typeof ORG_PERMISSION_ACTIONS)[number]}:${(typeof ORG_PERMISSION_ENTITIES)[number]}:${"own" | "any"}`;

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
 * Reuses existing Permission rows (e.g. `note` seeded in prisma/seed.ts) via upsert
 * so duplicate permissions are never created across platform and org roles.
 */
export async function ensureOrganisationPermissions() {
  const specs: Array<{
    action: string;
    entity: string;
    access: "own" | "any";
    description: string;
  }> = [];

  for (const entity of ORG_ADMIN_ENTITIES) {
    for (const action of ORG_PERMISSION_ACTIONS) {
      specs.push({
        action,
        entity,
        access: "any",
        description: `Organisation ${action} ${entity}`,
      });
    }
  }

  for (const action of ORG_PERMISSION_ACTIONS) {
    for (const access of ["own", "any"] as const) {
      specs.push({
        action,
        entity: ORG_NOTE_ENTITY,
        access,
        description: `Note ${action} (${access})`,
      });
    }
  }

  for (const entity of ORG_CLINIC_ENTITIES) {
    for (const action of ORG_PERMISSION_ACTIONS) {
      specs.push({
        action,
        entity,
        access: "any",
        description: `Clinic ${action} ${entity}`,
      });
    }
  }

  return Promise.all(
    specs.map((spec) =>
      prisma.permission.upsert({
        where: {
          action_entity_access: {
            action: spec.action,
            entity: spec.entity,
            access: spec.access,
          },
        },
        create: spec,
        update: {},
        select: { id: true, action: true, entity: true, access: true },
      })
    )
  );
}

async function createOrganisationRolesInTx(
  tx: Pick<typeof prisma, "role">,
  organisationId: string,
  permissions: Array<{
    id: string;
    action: string;
    entity: string;
    access: string;
  }>
) {
  const allPermissionIds = permissions.map((permission) => ({
    id: permission.id,
  }));

  const memberPermissionIds = permissions
    .filter(
      (permission) =>
        (permission.action === "read" &&
          (permission.entity === "organisation" ||
            permission.entity === "member" ||
            permission.entity === "clinic" ||
            permission.entity === "doctor" ||
            permission.entity === "patient" ||
            permission.entity === "appointment" ||
            permission.entity === "waiver") &&
          permission.access === "any") ||
        (permission.entity === "appointment" &&
          permission.action === "update" &&
          permission.access === "any") ||
        (permission.entity === "patient" &&
          (permission.action === "create" || permission.action === "update") &&
          permission.access === "any") ||
        (permission.entity === ORG_NOTE_ENTITY && permission.access === "own")
    )
    .map((permission) => ({ id: permission.id }));

  const clinicPermissionIds = (roleName: (typeof ORG_CLINIC_ROLES)[number]) => {
    const allowed = new Set<string>(CLINIC_ROLE_PERMISSION_KEYS[roleName]);
    return permissions
      .filter(
        (permission) =>
          permission.access === "any" &&
          allowed.has(`${permission.action}:${permission.entity}`)
      )
      .map((permission) => ({ id: permission.id }));
  };

  const roleSpecs = [
    {
      name: ORG_ROLE_OWNER,
      description: "Single organisation Owner with full workspace control",
      permissionIds: allPermissionIds,
    },
    {
      name: ORG_ROLE_MEMBER,
      description: "Standard organisation member with own note permissions",
      permissionIds: memberPermissionIds,
    },
    ...ORG_CLINIC_ROLES.map((roleName) => ({
      name: roleName,
      description: CLINIC_ROLE_DESCRIPTIONS[roleName],
      permissionIds: clinicPermissionIds(roleName),
    })),
  ];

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

  const createdRoles = await Promise.all(roleSpecs.map(ensureRole));
  const ownerRole = createdRoles.find((role) => role.name === ORG_ROLE_OWNER);
  const memberRole = createdRoles.find((role) => role.name === ORG_ROLE_MEMBER);
  if (!(ownerRole && memberRole)) {
    throw new Error("Organisation owner and member roles are required.");
  }

  return { ownerRole, memberRole, roles: createdRoles };
}

/**
 * Ensures tenant-scoped owner / member Role rows exist for the given
 * organisation without overwriting existing customized permission links.
 */
export async function ensureOrganisationRolesForOrganisation(
  organisationId: string
) {
  const permissions = await ensureOrganisationPermissions();
  const roles = await createOrganisationRolesInTx(
    prisma,
    organisationId,
    permissions
  );

  // Ensure existing Owner roles receive newly introduced admin permissions (e.g. api_token).
  await prisma.role.update({
    where: { id: roles.ownerRole.id },
    data: {
      permissions: {
        connect: permissions.map((permission) => ({ id: permission.id })),
      },
    },
  });

  const memberClinicPermissions = permissions.filter(
    (permission) =>
      (permission.action === "read" &&
        (permission.entity === "clinic" ||
          permission.entity === "doctor" ||
          permission.entity === "patient" ||
          permission.entity === "appointment")) ||
      (permission.entity === "appointment" && permission.action === "update") ||
      (permission.entity === "patient" &&
        (permission.action === "create" || permission.action === "update")) ||
      (permission.entity === "waiver" && permission.action === "read") ||
      (permission.entity === "journey" && permission.action === "read")
  );
  await prisma.role.update({
    where: { id: roles.memberRole.id },
    data: {
      permissions: {
        connect: memberClinicPermissions.map((permission) => ({
          id: permission.id,
        })),
      },
    },
  });

  await Promise.all(
    ORG_CLINIC_ROLES.map((roleName) => {
      const role = roles.roles.find((item) => item.name === roleName);
      if (!role) {
        return Promise.resolve();
      }
      const allowed = new Set<string>(CLINIC_ROLE_PERMISSION_KEYS[roleName]);
      const rolePermissions = permissions.filter(
        (permission) =>
          permission.access === "any" &&
          allowed.has(`${permission.action}:${permission.entity}`)
      );
      return prisma.role.update({
        where: { id: role.id },
        data: {
          permissions: {
            connect: rolePermissions.map((permission) => ({
              id: permission.id,
            })),
          },
        },
      });
    })
  );

  return roles;
}

/**
 * Backfills default `api_token` CRUD permissions onto an existing organisation's
 * Owner role if it was created before `api_token` permissions existed.
 */
export async function syncOwnerApiTokenPermissionsIfMissing(
  organisationId: string
) {
  const ownerRole = await prisma.role.findUnique({
    where: { scope_name: { scope: organisationId, name: ORG_ROLE_OWNER } },
    select: {
      id: true,
      permissions: {
        where: { entity: "api_token" },
        select: { id: true },
      },
    },
  });

  if (!ownerRole || ownerRole.permissions.length > 0) {
    return;
  }

  const apiTokenPermissions = await prisma.permission.findMany({
    where: { entity: "api_token", access: "any" },
    select: { id: true },
  });

  if (apiTokenPermissions.length === 0) {
    return;
  }

  await prisma.role.update({
    where: { id: ownerRole.id },
    data: {
      permissions: {
        connect: apiTokenPermissions.map((permission) => ({
          id: permission.id,
        })),
      },
    },
  });
}

export async function createOrganisationWithOwner({
  name,
  slug,
  supportEmail,
  ownerUserId,
  maxSeats = PRICING_PLANS[PLANS.FREE].maxSeats,
  trialEndsAt = getDefaultTrialEndDate(),
  setAsPrimary = true,
}: {
  name: string;
  slug: string;
  supportEmail?: string | null;
  ownerUserId: string;
  maxSeats?: number | null;
  trialEndsAt?: Date | null;
  setAsPrimary?: boolean;
}) {
  const existingMembership = await prisma.organisationMember.findUnique({
    where: { userId: ownerUserId },
    select: { id: true },
  });
  if (existingMembership) {
    throw new Error("USER_ALREADY_HAS_ORGANISATION");
  }

  const permissions = await ensureOrganisationPermissions();

  return prisma.$transaction(async (tx) => {
    const created = await tx.organisation.create({
      data: {
        name,
        slug,
        supportEmail: supportEmail || null,
        maxSeats,
        trialEndsAt,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        maxSeats: true,
        trialEndsAt: true,
      },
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
      await tx.user.update({
        where: { id: ownerUserId },
        data: { organisationId: created.id },
      });
    }

    return created;
  });
}

export async function findActivePendingInviteForEmail(email: string) {
  return prisma.organisationInvite.findFirst({
    where: {
      email: { equals: email.trim().toLowerCase(), mode: "insensitive" },
      status: "pending",
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      token: true,
      organisationId: true,
      organisation: { select: { name: true, slug: true } },
    },
  });
}

/**
 * Ensures non-invited users have a single primary Organisation + OrganisationMember row.
 * Invited users (who have a pending invite matching their email) are NOT given a personal workspace.
 */
export async function ensureUserHasOrganisation(user: {
  id: string;
  email: string;
  username: string;
  name: string | null;
}) {
  const existingMembership = await prisma.organisationMember.findUnique({
    where: { userId: user.id },
    select: { id: true, organisationId: true },
  });

  if (existingMembership) {
    await prisma.user.updateMany({
      where: {
        id: user.id,
        OR: [
          { organisationId: null },
          { organisationId: { not: existingMembership.organisationId } },
        ],
      },
      data: { organisationId: existingMembership.organisationId },
    });
    return {
      organisationId: existingMembership.organisationId,
      pendingInviteToken: null,
    };
  }

  const pendingInvite = await findActivePendingInviteForEmail(user.email);
  if (pendingInvite) {
    return {
      organisationId: null,
      pendingInviteToken: pendingInvite.token,
    };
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
    maxSeats: PRICING_PLANS[PLANS.FREE].maxSeats,
    trialEndsAt: getDefaultTrialEndDate(),
    setAsPrimary: true,
  });

  return { organisationId: organisation.id, pendingInviteToken: null };
}

export function createOrganisationInviteToken() {
  return createId();
}

export function getOrganisationInviteExpiry(days = 7) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}
