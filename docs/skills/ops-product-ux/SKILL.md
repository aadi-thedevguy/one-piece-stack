---
name: ops-product-ux
description: Product and UX context for One Piece Stack as an enterprise SaaS starter
categories:
  - product
  - ux
  - marketing
  - design
---

# One Piece Stack: Product & UX

## When to use this skill

- Designing or implementing marketing, app shell, admin, or org UX
- Choosing visual direction for new UI
- Deciding which SaaS pillars a feature belongs to

## Positioning

One Piece Stack is an **enterprise SaaS starter** in the same class as kits like [supastarter’s TanStack Start offering](https://supastarter.dev/tanstack-start) (Auth, Payments, Orgs, i18n, typed API, marketing, admin). **Inspired by that category — not a copy** of their site, pricing, or palette.

## Feature pillars

| Pillar | Expectation |
| --- | --- |
| Auth | Roles, permissions, superadmin; password/OAuth/2FA/passkeys |
| Payments | Dodo checkout, webhooks, subscriptions |
| Organizations | Invites, member roles, org switcher |
| i18n | Language switcher; locale-aware copy/mails |
| Typed API / Hono | Consistent server + resource routes |
| Marketing | Conversion landing, features + pricing |
| MDX | Blog, legal, docs from MDX |
| SaaS Admin UI | Superadmin user/org management |
| Contact | Marketing contact form |
| Offline local dev | Docker Compose services |
| Mails / storage / monitoring / E2E | Resend/SES + Inngest, R2/S3, Sentry, Playwright-style tests |

## App shell cues

- Org switcher in the authenticated chrome
- Member lists with role pills and invite actions
- Clear superadmin area separated from end-user settings

## Marketing cues

- Conversion-ready hero → features → pricing (don’t overload the first viewport)
- Legal/docs/blog from MDX
- Language switcher in marketing nav

## Visual direction

- Distinctive **single accent** (avoid purple AI-slop; do not copy peach / `#111010` from other starters)
- Generous radius, hairline borders, calm shadcn-compatible surfaces
- Dark mode supported; mobile-first
- Clarity over dense newspaper layouts; one job per section
- Imports: `~/` → `./app/*`; Ultracite/Biome for format/lint

## Related skills

- [`ops-ui-guidelines`](../ops-ui-guidelines/SKILL.md) — a11y and component conventions
- [`ops-shadcn`](../ops-shadcn/SKILL.md) — primitives
- [`ops-routing`](../ops-routing/SKILL.md) — marketing vs app routes
