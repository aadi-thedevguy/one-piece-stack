---
name: ops-dodo-payments
description: Dodo Payments subscriptions and webhooks for One Piece Stack
categories:
  - payments
  - subscriptions
  - dodo
---

# One Piece Stack: Dodo Payments

## When to use this skill

- Create/update products, customers, or subscriptions
- Handle payment webhooks
- Wire pricing / plan UI

## Repo map

- Client helpers: `~/lib/payment.server.ts` (`dodoClient`, `getOrCreateProduct`, `getOrCreateCustomer`, subscription helpers)
- Webhook route: `app/routes/resources/webhook.payment.tsx`
- Success UI: `app/routes/payment.success.tsx`
- Plans: `app/routes/plans.tsx`
- Env: `DODO_PAYMENTS_API_KEY` (see `.env.example`)

## Patterns

- Keep Dodo API calls in `~/lib/payment.server.ts`, not inline in components.
- Verify webhooks with the project’s webhook secret / standardwebhooks setup before mutating subscriptions.
- Persist `customerId` / subscription fields on the Prisma `User` model as already modeled.

## Upstream skill

```sh
npx skills add dodopayments/skills -y -p --agent cursor
```
