# MCP server

One Piece Stack exposes a [Model Context Protocol](https://modelcontextprotocol.io) server over **Streamable HTTP** using the official `@modelcontextprotocol/sdk`.

## Endpoint

| Method | Path | Transport |
| --- | --- | --- |
| `GET` / `POST` / `DELETE` | `/api/mcp` | Streamable HTTP (JSON responses enabled) |

Unauthenticated calls receive `401`.

## Authentication

Provide **one** of:

1. **Session cookie** — the existing `en_session` cookie from a logged-in browser/session (useful when the MCP client can forward cookies to your origin).
2. **Bearer API token** — `Authorization: Bearer ops_…` mapped to an `ApiToken` row (hashed at rest). Preferred for Cursor and other MCP clients.

Create a token (plaintext returned once — do not log it):

```ts
import { createApiToken } from "~/lib/auth/api-token.server";

const { token, tokenPrefix, id } = await createApiToken({
  userId: "<user-cuid>",
  name: "cursor-mcp",
});
// Store `token` in your MCP client secrets only.
```

Revoke with `revokeApiToken(id, userId)`.

### CSRF

Form CSRF (`validateCSRF` / `AuthenticityTokenInput`) applies only to HTML form actions. MCP clients send JSON-RPC and cannot attach those tokens, so `/api/mcp` does not require a CSRF field. **Auth is still required** on every request; dedicated MCP rate limits also apply.

## Authorization

| Audience | Tools | Checks |
| --- | --- | --- |
| Consumer (authenticated) | `list_notes`, `get_note`, `create_note`, `update_note`, `delete_note` | `*:note:own` permissions + ownership on every note id |
| Admin | `list_users`, `get_user` | Admin role (same idea as `requireUserWithRole(request, "admin")`); safe fields only |

Admin tools are registered only when the caller has the `admin` role. Note tools always enforce ownership (`ownerId === auth.userId`).

Passwords, password hashes, API token hashes, and other secrets are never returned.

## Cursor MCP config

Add to Cursor MCP settings (replace host and token):

```json
{
  "mcpServers": {
    "one-piece-stack": {
      "url": "http://localhost:3000/api/mcp",
      "headers": {
        "Authorization": "Bearer ops_YOUR_TOKEN_HERE"
      }
    }
  }
}
```

Smoke-test with curl:

```bash
curl -s -X POST http://localhost:3000/api/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -H "Authorization: Bearer ops_YOUR_TOKEN_HERE" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## Extending tools

1. Add a registrar under `server/mcp/tools/` (see `notes.ts` / `users.ts`).
2. Validate inputs with Zod; return JSON text content; never log secrets.
3. Call `assertMcpPermission` / `assertMcpAdmin` (or gate registration with `options.isAdmin`).
4. Export the registrar and append it to `toolRegistrars` in `server/mcp/tools/index.ts`.

`mountMcp` in `server/index.ts` already wires the HTTP surface — no change needed there for new tools.

## Schema

`ApiToken` lives in `prisma/schema.prisma`. Apply with your usual Prisma workflow (`pnpm db:push` or migrate).
