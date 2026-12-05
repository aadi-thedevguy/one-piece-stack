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

export async function ensureOrganisationPermissions() {
  const permissionQueries: ReturnType<
    typeof prisma.organisationPermission.upsert
  >[] = [];
  for (const entity of ORG_PERMISSION_ENTITIES) {
    for (const action of ORG_PERMISSION_ACTIONS) {
      permissionQueries.push(
        prisma.organisationPermission.upsert({
          where: {
            action_entity_access: { action, entity, access: "any" },
          },
          create: { action, entity, access: "any" },
          update: {},
          select: { id: true, action: true, entity: true, access: true },
        })
      );
    }
  }
  return Promise.all(permissionQueries);
}

function permissionMatches(
  permission: { action: string; entity: string },
  action: string,
  entity: string
) {
  return permission.action === action && permission.entity === entity;
}

export async function createDefaultOrganisationRoles(organisationId: string) {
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

  const [ownerRole, adminRole, memberRole] = await Promise.all([
    prisma.organisationRole.create({
      data: {
        name: ORG_ROLE_OWNER,
        description: "Organisation owner with full control",
        isSystem: true,
        organisationId,
        permissions: { connect: allPermissionIds },
      },
      select: { id: true, name: true },
    }),
    prisma.organisationRole.create({
      data: {
        name: ORG_ROLE_ADMIN,
        description: "Manage members, invites, and role permissions",
        isSystem: true,
        organisationId,
        permissions: { connect: adminPermissionIds },
      },
      select: { id: true, name: true },
    }),
    prisma.organisationRole.create({
      data: {
        name: ORG_ROLE_MEMBER,
        description: "Standard organisation member",
        isSystem: true,
        organisationId,
        permissions: { connect: memberPermissionIds },
      },
      select: { id: true, name: true },
    }),
  ]);

  return { ownerRole, adminRole, memberRole };
}

export async function createOrganisationWithOwner({
  name,
  slug,
  supportEmail,
  ownerUserId,
  maxSeats = null,
}: {
  name: string;
  slug: string;
  supportEmail?: string | null;
  ownerUserId: string;
  maxSeats?: number | null;
}) {
  const organisation = await prisma.organisation.create({
    data: {
      name,
      slug,
      supportEmail: supportEmail || null,
      maxSeats,
    },
    select: { id: true, name: true, slug: true, maxSeats: true },
  });

  const { ownerRole } = await createDefaultOrganisationRoles(organisation.id);

  await prisma.organisationMember.create({
    data: {
      organisationId: organisation.id,
      userId: ownerUserId,
      roleId: ownerRole.id,
    },
  });

  return organisation;
}

export function createOrganisationInviteToken() {
  return createId();
}

export function getOrganisationInviteExpiry(days = 7) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}
