---
name: ops-sentry
description: Sentry error monitoring for One Piece Stack (React Router + Node)
categories:
  - sentry
  - monitoring
  - errors
---

# One Piece Stack: Sentry

## When to use this skill

- Configure Sentry DSN / sampling
- Capture server or client exceptions
- Debug source maps / release health

## Repo map

- Server instrumentation: `server/instrument.server.ts` (loaded via `NODE_OPTIONS` in `pnpm start`)
- Hono `onError` in `server/index.ts` calls `Sentry.captureException`
- Example routes: `app/routes/sentry/*`
- Packages: `@sentry/react-router`, `@sentry/profiling-node`

## Patterns

- Prefer Sentry’s React Router integration over ad-hoc clients.
- Flush on fatal server errors before returning 500.
- Never log secrets into Sentry breadcrumbs.

## Upstream skill

```sh
npx skills add getsentry/skills -y -p --agent cursor
```
