import type { Prisma } from "prisma/generated/client";
import { prisma } from "~/lib/db.server";

const APP_SETTINGS_ID = "app";

export interface TrackEventInput {
  metadata?: Prisma.InputJsonValue;
  organisationId?: string | null;
  type: string;
  userId?: string | null;
  userRole?: string | null;
}

export async function getAppSettings() {
  return prisma.appSettings.upsert({
    where: { id: APP_SETTINGS_ID },
    create: { id: APP_SETTINGS_ID, eventTrackingEnabled: true },
    update: {},
  });
}

export async function setEventTrackingEnabled(enabled: boolean) {
  return prisma.appSettings.upsert({
    where: { id: APP_SETTINGS_ID },
    create: { id: APP_SETTINGS_ID, eventTrackingEnabled: enabled },
    update: { eventTrackingEnabled: enabled },
  });
}

export function parseSuperadminEmails(
  value: string | undefined = process.env.SUPERADMIN_EMAILS
) {
  if (!value) {
    return [];
  }
  return value
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export async function userIsSuperadmin(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      roles: { where: { scope: "platform" }, select: { name: true } },
    },
  });

  if (!user) {
    return false;
  }

  const roleNames = user.roles.map((role) => role.name);
  if (roleNames.includes("superadmin")) {
    return true;
  }

  const allowlist = parseSuperadminEmails();
  return allowlist.includes(user.email.toLowerCase());
}

/**
 * Resolves the actor's organisationId and effective role name for analytics events
 * when callers do not pass them explicitly.
 */
async function resolveEventActorContext(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      organisationId: true,
      roles: { where: { scope: "platform" }, select: { name: true } },
      organisationMemberships: {
        select: {
          organisationId: true,
          role: { select: { name: true } },
        },
        take: 1,
      },
    },
  });

  if (!user) {
    return { organisationId: null, userRole: null };
  }

  const membership = user.organisationMemberships[0] ?? null;
  const organisationId = membership?.organisationId ?? user.organisationId;
  const platformRoles = user.roles.map((role) => role.name);
  const isAllowlistedSuperadmin = parseSuperadminEmails().includes(
    user.email.toLowerCase()
  );

  let userRole = membership?.role.name ?? "user";
  if (platformRoles.includes("superadmin") || isAllowlistedSuperadmin) {
    userRole = "superadmin";
  }

  return { organisationId, userRole };
}

/**
 * Records a product analytics event enriched with actor role and organisation.
 * No-ops when tracking is disabled or persistence fails so callers never block.
 */
export async function trackEvent(input: TrackEventInput) {
  try {
    const settings = await getAppSettings();
    if (!settings.eventTrackingEnabled) {
      return;
    }

    let organisationId = input.organisationId ?? null;
    let userRole = input.userRole ?? null;

    if (input.userId && (organisationId === null || userRole === null)) {
      const resolved = await resolveEventActorContext(input.userId);
      organisationId = organisationId ?? resolved.organisationId;
      userRole = userRole ?? resolved.userRole;
    }

    await prisma.event.create({
      data: {
        type: input.type,
        userId: input.userId ?? undefined,
        userRole: userRole ?? undefined,
        organisationId: organisationId ?? undefined,
        metadata: input.metadata,
      },
    });
  } catch {
    // Intentionally swallow — analytics must not break primary flows.
  }
}
