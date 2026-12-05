# MCP server

One Piece Stack exposes a [Model Context Protocol](https://modelcontextprotocol.io) server over **Streamable HTTP** using the official `@modelcontextprotocol/sdk`.

## Endpoint

| Method | Path | Transport |
| --- | --- | --- |
| `GET` / `POST` / `DELETE` | `/api/mcp` | Streamable HTTP (JSON responses enabled) |

Unauthenticated calls receive `401`. Callers belonging to an organisation whose 15-day free trial has expired (without an active paid subscription) receive `403` (platform `superadmin` users are exempt).

## Authentication

Provide **one** of:

1. **Bearer API token (preferred for external MCP clients)** — `Authorization: Bearer ops_…` mapped via SHA-256 hash to an active `ApiToken` row (`findActiveApiTokenUser` in `app/lib/auth/api-token.server.ts`).
2. **Session cookie** — the existing `en_session` cookie from a logged-in browser/session, validated against non-expired `Session` rows.

Both methods resolve the caller's `McpAuthContext` with:
- `userId` and active check (`user.active === true`)
- Platform roles (`user`, `superadmin` — including `SUPERADMIN_EMAILS` allowlist)
- Organisation membership (`organisationId`, `organisationName`, `organisationSlug`, `organisationRoleName`, `isOrgOwner`)
- Combined permissions from platform roles and the caller's tenant-scoped `OrganisationMember` role
- Organisation trial/billing state (`isTrialExpired`)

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

## Authorization & Tenant Isolation

| Audience | Tools | Checks |
| --- | --- | --- |
| Org member / Note permissions | `list_notes`, `get_note`, `create_note`, `update_note`, `delete_note` | `*:note:own` for own notes; `*:note:any` grants access across members of the **same** `organisationId` only (`superadmin` can access across organisations) |
| Org member | `get_organisation` | Returns caller's organisation summary, seat usage, and billing/trial status (`superadmin` may pass `organisationId` or `slug`) |
| Org `read:member` / Owner / Superadmin | `list_users`, `get_user` | Non-superadmins are strictly scoped to users in their own `organisationId`; safe fields only |
| Org `read:invite` / Owner / Superadmin | `list_organisation_invites` | Lists active pending invites for the caller's organisation without exposing invite tokens |
| Org `read:role` / Owner / Superadmin | `list_organisation_roles` | Lists tenant-scoped roles and permissions for the caller's organisation |
| Org Owner / Superadmin | `update_organisation` | Updates the organisation display name (strictly Owner or Superadmin) |
| Platform Superadmin | `list_organisations` | Lists all organisations across the platform |

Passwords, password hashes, API token hashes, and invite tokens are never returned.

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

1. Add a registrar under `server/mcp/tools/` (see `notes.ts`, `users.ts`, `organisation.ts`).
2. Validate inputs with Zod; return JSON text content; never log secrets.
3. Enforce tenant isolation (`auth.organisationId`) for non-superadmin callers and call `assertMcpPermission` / `assertMcpOrgOwner` / `assertMcpSuperadmin` (or gate registration via `options`).
4. Export the registrar and append it to `toolRegistrars` in `server/mcp/tools/index.ts`.

`mountMcp` in `server/index.ts` already wires the HTTP surface — no change needed there for new tools.

## Schema

`ApiToken` lives in `prisma/schema.prisma`. Apply with your usual Prisma workflow (`pnpm db:push` or migrate).
