import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { RegisterToolsOptions } from "../types";
import { registerNoteTools } from "./notes";
import { registerOrganisationTools } from "./organisation";
import { registerAdminUserTools } from "./users";

export type ToolRegistrar = (
  server: McpServer,
  options: RegisterToolsOptions
) => void;

/**
 * Ordered registry of tool modules. Add a new registrar here to expose tools.
 */
export const toolRegistrars: ToolRegistrar[] = [
  registerNoteTools,
  registerAdminUserTools,
  registerOrganisationTools,
];

export function registerAllTools(
  server: McpServer,
  options: RegisterToolsOptions
): void {
  for (const register of toolRegistrars) {
    register(server, options);
  }
}
