/** Tenant-scoped Role.name values used for organisation membership (scope = organisationId). */
export const ORG_ROLE_OWNER = "owner";
/** Distinct from platform Role "admin" to avoid permission bleed. */
export const ORG_ROLE_ADMIN = "org-admin";
export const ORG_ROLE_MEMBER = "member";

export const ORG_SYSTEM_ROLES = [
  ORG_ROLE_OWNER,
  ORG_ROLE_ADMIN,
  ORG_ROLE_MEMBER,
] as const;

export type OrgSystemRole = (typeof ORG_SYSTEM_ROLES)[number];

export function isOrgSystemRole(roleName: string): roleName is OrgSystemRole {
  return (ORG_SYSTEM_ROLES as readonly string[]).includes(roleName);
}

export function formatOrgRoleLabel(roleName: string) {
  if (roleName === ORG_ROLE_OWNER) return "Owner";
  if (roleName === ORG_ROLE_ADMIN) return "Admin";
  if (roleName === ORG_ROLE_MEMBER) return "Member";
  return roleName.charAt(0).toUpperCase() + roleName.slice(1);
}

/**
 * Seat usage snapshot for future org billing.
 * Does not enforce payments — callers may gate invites when seats are full.
 */
export function getOrganisationSeatSummary({
  memberCount,
  pendingInviteCount,
  maxSeats,
}: {
  memberCount: number;
  pendingInviteCount: number;
  maxSeats: number | null;
}) {
  const seatsUsed = memberCount + pendingInviteCount;
  const seatsAvailable =
    maxSeats === null ? null : Math.max(maxSeats - seatsUsed, 0);
  const isLimited = maxSeats !== null;
  const isAtCapacity = isLimited && seatsAvailable === 0;

  return {
    memberCount,
    pendingInviteCount,
    maxSeats,
    seatsUsed,
    seatsAvailable,
    isLimited,
    isAtCapacity,
  };
}
