---
name: ops-shadcn
description: shadcn/ui + Radix component conventions for One Piece Stack
categories:
  - ui
  - shadcn
  - radix
  - tailwind
---

# One Piece Stack: shadcn/ui

## When to use this skill

- Add or customize UI primitives
- Compose accessible controls (dialogs, menus, forms)
- Align with Tailwind v4 + existing tokens

## Repo map

- Config: `components.json`
- Primitives: `app/components/ui/`
- Layout/forms helpers: `app/components/layout/`
- Utilities: `~/lib/utils.ts` (`cn` via `clsx` + `tailwind-merge`)

## Patterns

- Prefer existing `~/components/ui/*` before adding new primitives.
- Keep components accessible (Ultracite a11y rules in `AGENTS.md`).
- Always set `type` on buttons; pair click with keyboard handlers when using non-semantic elements.
- Import with `~/components/ui/button` (alias `~/`).

## Upstream skill

```sh
npx skills add shadcn/ui -y -p --agent cursor
```
