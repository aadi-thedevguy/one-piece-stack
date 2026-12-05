---
name: ops-inngest
description: Inngest background jobs and crons for One Piece Stack
categories:
  - inngest
  - jobs
  - queues
  - email
---

# One Piece Stack: Inngest

## When to use this skill

- Add background jobs, retries, or cron workflows
- Queue side effects (email, webhooks, AI steps)
- Run the local Inngest dev server

## Repo map

- Client + functions: `~/lib/inngest.server.ts`
- HTTP serve: `server/index.ts` → `/api/inngest`
- Dev CLI: `pnpm dev:inngest` (points at `http://localhost:3000/api/inngest`)
- First function: `sendEmailBackground` on event `email/send`

## Patterns

```typescript
import { inngest } from "~/lib/inngest.server";

await inngest.send({
  name: "email/send",
  data: { /* payload */ },
});
```

- Register new functions in `functions` export and keep handlers idempotent.
- Use `step.run` for retryable units of work.
- Prefer Inngest for anything that can fail transiently (email, payment follow-ups) instead of blocking the request.

## Upstream skill

No official `npx skills add` package yet — keep this local guide as the source of truth.
