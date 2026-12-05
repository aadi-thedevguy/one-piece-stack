# One Piece Stack — AI Skills

Project-local agent skills adapted from [Epic Stack skills](https://github.com/epicweb-dev/epic-stack/tree/main/docs/skills), tailored to this repo’s stack and design principles.


## Product & UX context

Enterprise SaaS starter positioning (same *class* as [supastarter TanStack Start](https://supastarter.dev/tanstack-start) — Auth, Payments, Orgs, i18n, typed API, marketing, admin) — **adapt, don’t clone**.

- **Pillars:** Auth (+ roles/superadmin), Payments, Organizations (invites/roles), i18n language switcher, typed API/Hono, marketing site, MDX blog/legal, SaaS Admin UI, contact form, offline local dev, mails, storage, monitoring, E2E
- **App shell:** org switcher, member lists with role pills, invite actions, clear superadmin area
- **Marketing:** conversion landing, features + pricing, MDX legal/docs/blog, language switcher in nav
- **Visuals:** one distinctive accent (avoid purple AI-slop and peach/#111010 clones), generous radius, hairline borders, shadcn-compatible, dark mode, mobile-first, clarity over dense layouts
- **Engineering defaults:** `~/` path alias; Ultracite/Biome

Full write-up: [`ops-product-ux`](./ops-product-ux/SKILL.md). Also mirrored in root [`AGENTS.md`](../../AGENTS.md).

## Core skills (Epic mirrors)

| Skill | Mirrors | Focus |
| --- | --- | --- |
| [`ops-auth`](./ops-auth/SKILL.md) | `epic-auth` | Sessions, OAuth, 2FA, passkeys |
| [`ops-caching`](./ops-caching/SKILL.md) | `epic-caching` | cachified + LRU + Redis |
| [`ops-database`](./ops-database/SKILL.md) | `epic-database` | Prisma v7 + PostgreSQL |
| [`ops-deployment`](./ops-deployment/SKILL.md) | `epic-deployment` | Docker + GHCR CI |
| [`ops-forms`](./ops-forms/SKILL.md) | `epic-forms` | Conform + Zod |
| [`ops-permissions`](./ops-permissions/SKILL.md) | `epic-permissions` | RBAC action/entity/access |
| [`ops-react-patterns`](./ops-react-patterns/SKILL.md) | `epic-react-patterns` | Loaders, performance |
| [`ops-routing`](./ops-routing/SKILL.md) | `epic-routing` | React Router 7 + auto-routes |
| [`ops-security`](./ops-security/SKILL.md) | `epic-security` | CSP, honeypot, Hono rate limits |
| [`ops-testing`](./ops-testing/SKILL.md) | `epic-testing` | User-resembling tests |
| [`ops-ui-guidelines`](./ops-ui-guidelines/SKILL.md) | `epic-ui-guidelines` | a11y, Tailwind, shadcn |
| [`ops-product-ux`](./ops-product-ux/SKILL.md) | _(One Piece)_ | Product/UX: SaaS pillars, shell, marketing, visuals |

## Service skills (this stack)

Lean, repo-specific guides. Prefer these for day-to-day work in this codebase; install upstream packages when you want deeper vendor docs.

| Skill | Install upstream (optional) |
| --- | --- |
| [`ops-hono`](./ops-hono/SKILL.md) | `npx skills add honojs/skills` |
| [`ops-react-email`](./ops-react-email/SKILL.md) | `npx skills add resend/react-email` |
| [`ops-shadcn`](./ops-shadcn/SKILL.md) | `npx skills add shadcn/ui` |
| [`ops-prisma`](./ops-prisma/SKILL.md) | `npx skills add prisma/skills` |
| [`ops-dodo-payments`](./ops-dodo-payments/SKILL.md) | `npx skills add dodopayments/skills` |
| [`ops-sentry`](./ops-sentry/SKILL.md) | `npx skills add getsentry/skills` |
| [`ops-aws-sdk`](./ops-aws-sdk/SKILL.md) | `npx skills add aws/agent-toolkit-for-aws/skills --skill aws-sdk-js-v3-usage` |
| [`ops-inngest`](./ops-inngest/SKILL.md) | _(no official skills package; use this guide)_ |

## How these differ from Epic Stack

- **Branding / paths**: One Piece Stack; imports use `~/` → `./app/*` (not `#app/`).
- **Lint/format**: Ultracite + Biome (+ Oxlint), not Prettier/ESLint-only.
- **Server**: React Router 7 + Hono (`server/index.ts` via `react-router-hono-server`).
- **Database**: PostgreSQL + Prisma v7 (`@prisma/adapter-pg`), not SQLite/LiteFS.
- **Cache**: LRU + optional Redis, not SQLite cache DB.
- **Deploy**: Docker + GHCR workflow, not Fly.io/LiteFS volumes.
- **Email**: Resend or AWS SES through `~/lib/email.server.ts`, queued with Inngest.
- **Payments**: Dodo Payments (`~/lib/payment.server.ts`).
- **Observability**: Sentry (`server/instrument.server.ts`, `@sentry/react-router`).

## Installing upstream skills (agents / Cursor)

Installs land under `.agents/skills/` and are recorded in `skills-lock.json` (project scope).

```sh
# Core vendor packages used by this stack
npx skills add honojs/skills -y -p --agent cursor
npx skills add resend/react-email -y -p --agent cursor
npx skills add shadcn/ui -y -p --agent cursor
npx skills add prisma/skills -y -p --agent cursor
npx skills add dodopayments/skills -y -p --agent cursor
npx skills add getsentry/skills -y -p --agent cursor  # optional; see note below
npx skills add aws/agent-toolkit-for-aws/skills --skill aws-sdk-js-v3-usage -y -p --agent cursor
```

Flags:

- `-p` / `--project` — install into this repo (not global)
- `-y` — non-interactive defaults
- `--agent cursor` — link for Cursor discovery
- `--bypass-audit` — only if you have already reviewed the package

List / update:

```sh
npx skills list
npx skills update -p -y
```

## Discoverability

- Agents: start at root [`AGENTS.md`](../../AGENTS.md) (Ultracite rules + skills pointers).
- Humans / CI agents: prefer `docs/skills/` as the source of truth for One Piece–specific guidance.
- Upstream `.agents/skills/` copies are optional supplements; when guidance conflicts, **this repo’s `docs/skills` + `AGENTS.md` win**.


> **Note on `getsentry/skills`:** that package currently ships many Sentry-internal agent skills (blog, django, PR tooling, etc.). Prefer the local [`ops-sentry`](./ops-sentry/SKILL.md) guide for this app. Only install the upstream package if you intentionally want those extras.

