import type { OrgPermissionString } from "~/lib/organisation.server";
import type { PermissionString } from "~/lib/utils";

export type McpAuthMethod = "session" | "api_token";

export type McpRoleName = "user" | "superadmin";

export type McpPermissionString = PermissionString | OrgPermissionString;

export interface McpPermission {
  access: string;
  action: string;
  entity: string;
}

export interface McpAuthContext {
  authMethod: McpAuthMethod;
  /** Opaque token id or session id — never log secrets */
  credentialId: string;
  isOrgOwner: boolean;
  isSuperadmin: boolean;
  isTrialExpired: boolean;
  organisationId: string | null;
  organisationName: string | null;
  organisationRoleName: string | null;
  organisationSlug: string | null;
  permissions: McpPermission[];
  roles: McpRoleName[];
  userId: string;
}

export interface RegisterToolsOptions {
  auth: McpAuthContext;
  hasPermission: (permission: McpPermissionString) => boolean;
  isAdmin: boolean;
  isOrgOwner: boolean;
  isSuperadmin: boolean;
}
