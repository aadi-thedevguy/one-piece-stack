/** Tenant-scoped system Role.name values used for organisation membership (scope = organisationId). */
export const ORG_ROLE_OWNER = "owner";
export const ORG_ROLE_MEMBER = "member";
export const ORG_ROLE_RECEPTIONIST = "receptionist";
export const ORG_ROLE_COMPOUNDER = "compounder";
export const ORG_ROLE_JUNIOR_DOCTOR = "junior_doctor";
export const ORG_ROLE_SENIOR_DOCTOR = "senior_doctor";

export const ORG_CLINIC_ROLES = [
  ORG_ROLE_RECEPTIONIST,
  ORG_ROLE_COMPOUNDER,
  ORG_ROLE_JUNIOR_DOCTOR,
  ORG_ROLE_SENIOR_DOCTOR,
] as const;

export const ORG_SYSTEM_ROLES = [
  ORG_ROLE_OWNER,
  ORG_ROLE_MEMBER,
  ...ORG_CLINIC_ROLES,
] as const;

export type OrgSystemRole = (typeof ORG_SYSTEM_ROLES)[number];

export function isOrgSystemRole(roleName: string): roleName is OrgSystemRole {
  return (ORG_SYSTEM_ROLES as readonly string[]).includes(roleName);
}

const ROLE_SEPARATOR_REGEX = /[-_\s]+/;

export function formatOrgRoleLabel(roleName: string) {
  if (roleName === ORG_ROLE_OWNER) return "Owner";
  if (roleName === ORG_ROLE_MEMBER) return "Member";
  if (roleName === ORG_ROLE_RECEPTIONIST) return "Receptionist";
  if (roleName === ORG_ROLE_COMPOUNDER) return "Compounder";
  if (roleName === ORG_ROLE_JUNIOR_DOCTOR) return "Junior doctor";
  if (roleName === ORG_ROLE_SENIOR_DOCTOR) return "Senior doctor";
  return roleName
    .split(ROLE_SEPARATOR_REGEX)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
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
