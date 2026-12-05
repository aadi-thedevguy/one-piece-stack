---
name: ops-hono
description: Hono server patterns for One Piece Stack (react-router-hono-server)
categories:
  - hono
  - server
  - middleware
---

# One Piece Stack: Hono

## When to use this skill

- Add or change HTTP middleware (CSP, rate limit, secure headers, logging)
- Mount non-RR endpoints (Inngest, health-adjacent APIs)
- Debug production server entry / load context

## Repo map

- Server entry: `server/index.ts` (`createHonoServer` from `react-router-hono-server/node`)
- Middleware: `server/middleware/` (`cspnonce`, `secure`, `rate-limit`, `epic-logger`, …)
- Inngest serve: `POST/GET/PUT /api/inngest` via `inngest/hono`
- Errors: `server.onError` → Sentry `captureException` + `flush`

## Patterns

```typescript
import { Hono } from "hono/quick";
import { createHonoServer } from "react-router-hono-server/node";

export default createHonoServer({
  app: new Hono(),
  defaultLogger: false,
  getLoadContext: (_c, { build }) => {
    // Pass build/nonce into React Router loaders via RouterContextProvider
  },
  configure: (server) => {
    server.use("*", /* middleware */);
  },
});
```

Prefer Hono middleware for cross-cutting HTTP concerns; keep domain logic in React Router loaders/actions and `~/lib/*`.

## Upstream skill

```sh
npx skills add honojs/skills -y -p --agent cursor
```

Installs `hono`, `hono-jsx`, `hono-void` under `.agents/skills/`. Use upstream for general Hono APIs; use this skill for One Piece wiring.
