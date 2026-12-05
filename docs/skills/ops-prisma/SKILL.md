---
name: ops-prisma
description: Prisma v7 usage specific to One Piece Stack (PostgreSQL adapter)
categories:
  - prisma
  - database
  - postgresql
---

# One Piece Stack: Prisma

## When to use this skill

- Edit schema / relations / indexes
- Generate client or run migrations/seed
- Optimize queries with `select` / indexes

## Repo map

- Schema: `prisma/schema.prisma` (client output `prisma/generated`)
- Config: `prisma.config.ts`
- Singleton client: `~/lib/db.server.ts` (`PrismaPg` adapter + `@epic-web/remember`)
- Seed: `prisma/seed.ts`
- Broader patterns: [`ops-database`](../ops-database/SKILL.md)

## Commands

```sh
pnpm db:generate
pnpm db:push
pnpm db:migrate
pnpm db:seed
pnpm db:studio
```

Import types/client from `prisma/generated/client` (not `@prisma/client` model re-exports casually). Prefer `select` to fetch only needed fields.

## Upstream skill

```sh
npx skills add prisma/skills -y -p --agent cursor
```
