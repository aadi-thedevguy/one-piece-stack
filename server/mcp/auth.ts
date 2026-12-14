import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { sessionKey } from "~/constants/keys";
import { parseSuperadminEmails } from "~/lib/analytics.server";
import { findActiveApiTokenUser } from "~/lib/auth/api-token.server";
import { authSessionStorage } from "~/lib/auth/session.server";
import { getOrganisationBillingStateByOrgId } from "~/lib/billing.server";
import { prisma } from "~/lib/db.server";
import { ORG_ROLE_OWNER } from "~/lib/organisation";
import { type PermissionString, parsePermissionString } from "~/lib/utils";
import type {
  McpAuthContext,
  McpPermission,
  McpPermissionString,
  McpRoleName,
} from "./types";

const BEARER_RE = /^Bearer\s+(.+)$/i;

interface RoleWithPermissions {
  name: string;
  permissions: McpPermission[];
}

interface MembershipWithRole {
  organisation: { id: string; name: string; slug: string };
  organisationId: string;
  role: RoleWithPermissions;
}

async function toAuthContext({
  userId,
  email,
  authMethod,
  credentialId,
  roles,
  membership,
}: {
  userId: string;
  email: string;
  authMethod: McpAuthContext["authMethod"];
  credentialId: string;
  roles: RoleWithPermissions[];
  membership: MembershipWithRole | null;
}): Promise<McpAuthContext> {
  const roleNames = roles
    .map((role) => role.name)
    .filter(
      (name): name is McpRoleName => name === "user" || name === "superadmin"
    );

  const isAllowlistedSuperadmin = parseSuperadminEmails().includes(
    email.toLowerCase()
  );
  const isSuperadmin =
    roleNames.includes("superadmin") || isAllowlistedSuperadmin;

  const organisationId = membership?.organisationId ?? null;
  const organisationRoleName = membership?.role.name ?? null;
  const isOrgOwner = organisationRoleName === ORG_ROLE_OWNER;

  let isTrialExpired = false;
  if (!isSuperadmin && organisationId) {
    const billingState =
      await getOrganisationBillingStateByOrgId(organisationId);
    isTrialExpired = Boolean(billingState?.isExpired);
  }

  return {
    userId,
    authMethod,
    credentialId,
    roles: roleNames,
    isSuperadmin,
    isOrgOwner,
    isTrialExpired,
    organisationId,
    organisationName: membership?.organisation.name ?? null,
    organisationSlug: membership?.organisation.slug ?? null,
    organisationRoleName,
    permissions: [
      ...roles.flatMap((role) => role.permissions),
      ...(membership?.role.permissions ?? []),
    ],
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

  if (!(session?.user.id && session.user.active)) return null;

  return toAuthContext({
    userId: session.user.id,
    email: session.user.email,
    authMethod: "session",
    credentialId: session.id,
    roles: session.user.roles,
    membership: session.user.organisationMemberships[0] ?? null,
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
    email: result.email,
    authMethod: "api_token",
    credentialId: result.tokenId,
    roles: result.roles,
    membership: result.membership,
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
  permission: McpPermissionString
): boolean {
  if (auth.isSuperadmin) {
    return true;
  }
  const { action, entity, access } = parsePermissionString(
    permission as PermissionString
  );
  return auth.permissions.some((entry) => {
    if (entry.entity !== entity || entry.action !== action) return false;
    if (!access) return true;
    if (access.includes(entry.access as "own" | "any")) return true;
    // `any` implies `own` for the same action/entity
    return entry.access === "any" && access.includes("own");
  });
}

export function mcpAuthIsAdmin(auth: McpAuthContext): boolean {
  return auth.isSuperadmin || auth.isOrgOwner;
}

export function mcpAuthIsSuperadmin(auth: McpAuthContext): boolean {
  return auth.isSuperadmin;
}

export function mcpAuthIsOrgOwner(auth: McpAuthContext): boolean {
  return auth.isOrgOwner;
}

/** Require platform superadmin or organisation Owner role without redirects. */
export function assertMcpAdmin(auth: McpAuthContext): void {
  if (!mcpAuthIsAdmin(auth)) {
    throw new McpAuthError(
      "Platform superadmin or organisation Owner role required",
      403
    );
  }
}

export function assertMcpSuperadmin(auth: McpAuthContext): void {
  if (!auth.isSuperadmin) {
    throw new McpAuthError("Superadmin role required", 403);
  }
}

export function assertMcpOrgOwner(auth: McpAuthContext): void {
  if (!(auth.isSuperadmin || auth.isOrgOwner)) {
    throw new McpAuthError("Organisation Owner role required", 403);
  }
}

export function assertMcpPermission(
  auth: McpAuthContext,
  permission: McpPermissionString
): void {
  if (!mcpAuthHasPermission(auth, permission)) {
    const parsed = parsePermissionString(permission as PermissionString);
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
    scopes: [
      ...auth.roles,
      ...(auth.organisationRoleName
        ? [`org:${auth.organisationRoleName}`]
        : []),
    ],
    extra: {
      authMethod: auth.authMethod,
      userId: auth.userId,
      roles: auth.roles,
      isSuperadmin: auth.isSuperadmin,
      isOrgOwner: auth.isOrgOwner,
      organisationId: auth.organisationId,
      organisationSlug: auth.organisationSlug,
      organisationRoleName: auth.organisationRoleName,
    },
  };
}
