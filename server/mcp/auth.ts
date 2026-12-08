import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { sessionKey } from "~/constants/keys";
import { findActiveApiTokenUser } from "~/lib/auth/api-token.server";
import { authSessionStorage } from "~/lib/auth/session.server";
import { prisma } from "~/lib/db.server";
import { type PermissionString, parsePermissionString } from "~/lib/utils";
import type { McpAuthContext, McpRoleName } from "./types";

const BEARER_RE = /^Bearer\s+(.+)$/i;

function toAuthContext({
  userId,
  authMethod,
  credentialId,
  roles,
}: {
  userId: string;
  authMethod: McpAuthContext["authMethod"];
  credentialId: string;
  roles: Array<{
    name: string;
    permissions: Array<{ action: string; entity: string; access: string }>;
  }>;
}): McpAuthContext {
  const roleNames = roles
    .map((role) => role.name)
    .filter((name): name is McpRoleName => name === "user" || name === "admin");

  return {
    userId,
    authMethod,
    credentialId,
    roles: roleNames,
    permissions: roles.flatMap((role) => role.permissions),
  };
}

async function authenticateFromSession(
  request: Request
): Promise<McpAuthContext | null> {
  const authSession = await authSessionStorage.getSession(
    request.headers.get("cookie")
  );
  const sessionId = authSession.get(sessionKey);
  if (!sessionId || typeof sessionId !== "string") return null;

  const session = await prisma.session.findUnique({
    where: { id: sessionId, expirationDate: { gt: new Date() } },
    select: {
      id: true,
      user: {
        select: {
          id: true,
          active: true,
          roles: {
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
  });

  if (!(session?.user.id && session.user.active)) return null;

  return toAuthContext({
    userId: session.user.id,
    authMethod: "session",
    credentialId: session.id,
    roles: session.user.roles,
  });
}

async function authenticateFromBearer(
  request: Request
): Promise<McpAuthContext | null> {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = BEARER_RE.exec(header);
  const rawToken = match?.at(1)?.trim();
  if (!rawToken) return null;

  const result = await findActiveApiTokenUser(rawToken);
  if (!result) return null;

  return toAuthContext({
    userId: result.userId,
    authMethod: "api_token",
    credentialId: result.tokenId,
    roles: result.roles,
  });
}

/**
 * Authenticate MCP callers via Bearer API token (preferred for clients)
 * or existing session cookie. Never redirects — returns null on failure.
 */
export async function authenticateMcpRequest(
  request: Request
): Promise<McpAuthContext | null> {
  const fromBearer = await authenticateFromBearer(request);
  if (fromBearer) return fromBearer;
  return authenticateFromSession(request);
}

export function mcpAuthHasPermission(
  auth: McpAuthContext,
  permission: PermissionString
): boolean {
  const { action, entity, access } = parsePermissionString(permission);
  return auth.permissions.some((entry) => {
    if (entry.entity !== entity || entry.action !== action) return false;
    if (!access) return true;
    if (access.includes(entry.access as "own" | "any")) return true;
    // `any` implies `own` for the same action/entity
    return entry.access === "any" && access.includes("own");
  });
}

export function mcpAuthIsAdmin(auth: McpAuthContext): boolean {
  return auth.roles.includes("admin");
}

/** Require admin role — mirrors requireUserWithRole("admin") without redirects. */
export function assertMcpAdmin(auth: McpAuthContext): void {
  if (!mcpAuthIsAdmin(auth)) {
    throw new McpAuthError("Admin role required", 403);
  }
}

export function assertMcpPermission(
  auth: McpAuthContext,
  permission: PermissionString
): void {
  if (!mcpAuthHasPermission(auth, permission)) {
    const parsed = parsePermissionString(permission);
    throw new McpAuthError(
      `Missing permission: ${parsed.action}:${parsed.entity}`,
      403
    );
  }
}

export class McpAuthError extends Error {
  readonly status: number;

  constructor(message: string, status = 401) {
    super(message);
    this.name = "McpAuthError";
    this.status = status;
  }
}

export function toMcpAuthInfo(auth: McpAuthContext): AuthInfo {
  return {
    token: auth.credentialId,
    clientId: auth.userId,
    scopes: auth.roles,
    extra: {
      authMethod: auth.authMethod,
      userId: auth.userId,
      roles: auth.roles,
    },
  };
}
