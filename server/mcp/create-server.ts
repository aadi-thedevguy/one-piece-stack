import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { mcpAuthHasPermission, mcpAuthIsAdmin } from "./auth";
import { registerAllTools } from "./tools";
import type { McpAuthContext } from "./types";

export function createAppMcpServer(auth: McpAuthContext): McpServer {
  const server = new McpServer({
    name: "one-piece-stack",
    version: "1.0.0",
  });

  registerAllTools(server, {
    auth,
    isAdmin: mcpAuthIsAdmin(auth),
    hasPermission: (permission) => mcpAuthHasPermission(auth, permission),
  });

  return server;
}
