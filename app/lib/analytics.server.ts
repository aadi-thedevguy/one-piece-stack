import type { Prisma } from "prisma/generated/client";
import { prisma } from "~/lib/db.server";

const APP_SETTINGS_ID = "app";

export interface TrackEventInput {
  metadata?: Prisma.InputJsonValue;
  organisationId?: string | null;
  type: string;
  userId?: string | null;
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

/**
 * Records a product analytics event. No-ops when tracking is disabled
 * or when persistence fails so callers are never blocked.
 */
export async function trackEvent(input: TrackEventInput) {
  try {
    const settings = await getAppSettings();
    if (!settings.eventTrackingEnabled) {
      return;
    }

    await prisma.event.create({
      data: {
        type: input.type,
        userId: input.userId ?? undefined,
        organisationId: input.organisationId ?? undefined,
        metadata: input.metadata,
      },
    });
  } catch {
    // Intentionally swallow — analytics must not break primary flows.
  }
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

  if (!roleNames.includes("admin")) {
    return false;
  }

  const allowlist = parseSuperadminEmails();
  return allowlist.includes(user.email.toLowerCase());
}
