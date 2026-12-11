import { prisma } from "~/lib/db.server";

/**
 * Resolve the org support inbox for public contact form emails.
 *
 * Organisation / supportEmail is not modeled yet (Task 1). Until then:
 * 1. SUPPORT_EMAIL env var (preferred explicit override)
 * 2. First user with role "admin"
 * 3. EMAIL_FROM (system sender — last resort so mail still delivers)
 */
export async function resolveSupportEmail(): Promise<string> {
  const configured = process.env.SUPPORT_EMAIL?.trim();
  if (configured) {
    return configured;
  }

  const admin = await prisma.user.findFirst({
    where: { roles: { some: { name: "admin", scope: "platform" } } },
    select: { email: true },
    orderBy: { createdAt: "asc" },
  });

  if (admin?.email) {
    return admin.email;
  }

  return process.env.EMAIL_FROM;
}
