import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "../db.server";

const TOKEN_PREFIX = "ops_";
const TOKEN_BYTES = 32;

export function hashApiToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

export function generateRawApiToken(): string {
  return `${TOKEN_PREFIX}${randomBytes(TOKEN_BYTES).toString("base64url")}`;
}

function safeEqualHex(a: string, b: string): boolean {
  try {
    const left = Buffer.from(a, "hex");
    const right = Buffer.from(b, "hex");
    if (left.length !== right.length) return false;
    return timingSafeEqual(left, right);
  } catch {
    return false;
  }
}

/**
 * Creates an API token for a user. Returns the plaintext token once —
 * callers must not log it.
 */
export async function createApiToken({
  userId,
  name,
  expiresAt,
}: {
  userId: string;
  name: string;
  expiresAt?: Date | null;
}) {
  const rawToken = generateRawApiToken();
  const tokenHash = hashApiToken(rawToken);
  const tokenPrefix = rawToken.slice(0, 12);

  const record = await prisma.apiToken.create({
    data: {
      name,
      tokenHash,
      tokenPrefix,
      userId,
      expiresAt: expiresAt ?? null,
    },
    select: {
      id: true,
      name: true,
      tokenPrefix: true,
      expiresAt: true,
      createdAt: true,
    },
  });

  return { ...record, token: rawToken };
}

export async function findActiveApiTokenUser(rawToken: string) {
  if (!(rawToken.startsWith(TOKEN_PREFIX) && rawToken.length > 20)) {
    return null;
  }

  const tokenHash = hashApiToken(rawToken);
  const token = await prisma.apiToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      tokenHash: true,
      revokedAt: true,
      expiresAt: true,
      user: {
        select: {
          id: true,
          email: true,
          active: true,
          roles: {
            where: { scope: "platform" },
            select: {
              name: true,
              permissions: {
                select: { action: true, entity: true, access: true },
              },
            },
          },
          organisationMemberships: {
            take: 1,
            select: {
              organisationId: true,
              organisation: {
                select: { id: true, name: true, slug: true },
              },
              role: {
                select: {
                  name: true,
                  permissions: {
                    select: { action: true, entity: true, access: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!token) return null;
  if (!safeEqualHex(token.tokenHash, tokenHash)) return null;
  if (token.revokedAt) return null;
  if (token.expiresAt && token.expiresAt.getTime() <= Date.now()) return null;
  if (!token.user.active) return null;

  // Fire-and-forget last-used stamp; never await in the hot path failure modes
  prisma.apiToken
    .update({
      where: { id: token.id },
      data: { lastUsedAt: new Date() },
    })
    .catch(() => {
      // Intentionally ignore — auth success must not depend on audit write
    });

  return {
    tokenId: token.id,
    userId: token.user.id,
    email: token.user.email,
    roles: token.user.roles,
    membership: token.user.organisationMemberships[0] ?? null,
  };
}

export async function revokeApiToken(tokenId: string, userId: string) {
  return prisma.apiToken.updateMany({
    where: { id: tokenId, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function updateApiTokenExpiry({
  tokenId,
  userId,
  expiresAt,
}: {
  tokenId: string;
  userId: string;
  expiresAt: Date | null;
}) {
  return prisma.apiToken.updateMany({
    where: { id: tokenId, userId, revokedAt: null },
    data: { expiresAt },
  });
}

export async function deleteApiToken(tokenId: string, userId: string) {
  return prisma.apiToken.deleteMany({
    where: { id: tokenId, userId },
  });
}
