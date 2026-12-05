import type { PermissionString } from "~/lib/utils";

export type McpAuthMethod = "session" | "api_token";

export type McpRoleName = "user" | "admin";

export interface McpPermission {
  access: string;
  action: string;
  entity: string;
}

export interface McpAuthContext {
  authMethod: McpAuthMethod;
  /** Opaque token id or session id — never log secrets */
  credentialId: string;
  permissions: McpPermission[];
  roles: McpRoleName[];
  userId: string;
}

export interface McpToolResult {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

export interface RegisterToolsOptions {
  auth: McpAuthContext;
  hasPermission: (permission: PermissionString) => boolean;
  isAdmin: boolean;
}
