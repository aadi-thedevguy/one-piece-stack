import { getConnInfo } from "@hono/node-server/conninfo";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { Context, Hono } from "hono";
import { rateLimiter } from "hono-rate-limiter";
import { authenticateMcpRequest, toMcpAuthInfo } from "./auth";
import { createAppMcpServer } from "./create-server";

export const MCP_PATH = "/api/mcp";

const IS_PROD = process.env.NODE_ENV === "production";
const maxMultiple =
  !IS_PROD || process.env.PLAYWRIGHT_TEST_BASE_URL ? 10_000 : 1;

/**
 * Dedicated MCP rate limit — tighter than general API traffic.
 *
 * CSRF: remix-utils CSRF is enforced only on HTML form actions via
 * `validateCSRF(formData, headers)`. MCP Streamable HTTP speaks JSON-RPC and
 * MCP clients cannot supply AuthenticityToken form fields, so form CSRF is not
 * applied on this route. Authentication remains mandatory (session cookie or
 * Bearer API token) on every request.
 */
const mcpRateLimit = rateLimiter({
  windowMs: 60 * 1000,
  limit: 60 * maxMultiple,
  keyGenerator: (c: Context) => {
    const info = getConnInfo(c);
    return (
      c.req.header("cf-connecting-ip") || info.remote.address || "mcp-anonymous"
    );
  },
});

async function handleMcpRequest(c: Context) {
  const auth = await authenticateMcpRequest(c.req.raw);
  if (!auth) {
    return c.json(
      {
        jsonrpc: "2.0",
        error: {
          code: -32_000,
          message: "Unauthorized: provide session cookie or Bearer API token",
        },
        id: null,
      },
      401
    );
  }

  if (auth.isTrialExpired && !auth.isSuperadmin) {
    return c.json(
      {
        jsonrpc: "2.0",
        error: {
          code: -32_000,
          message:
            "Forbidden: your organisation's free trial has expired — the Owner must upgrade to a paid plan",
        },
        id: null,
      },
      403
    );
  }

  const mcpServer = createAppMcpServer(auth);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  await mcpServer.connect(transport);
  return transport.handleRequest(c.req.raw, {
    authInfo: toMcpAuthInfo(auth),
  });
}

/**
 * Mount Streamable HTTP MCP at `/api/mcp`.
 * Stateless per-request servers keep authz scoped to the caller.
 */
export function mountMcp(server: Hono): void {
  server.use(MCP_PATH, mcpRateLimit);
  server.use(`${MCP_PATH}/*`, mcpRateLimit);
  server.on(["GET", "POST", "DELETE"], MCP_PATH, handleMcpRequest);
  server.on(["GET", "POST", "DELETE"], `${MCP_PATH}/*`, handleMcpRequest);
}
