---
name: ops-react-email
description: React Email + Resend/SES sending patterns for One Piece Stack
categories:
  - email
  - react-email
  - resend
  - ses
---

# One Piece Stack: React Email

## When to use this skill

- Create or edit transactional email templates
- Change email provider (Resend vs AWS SES)
- Debug queued email delivery via Inngest

## Repo map

- Templates: `app/components/mails/*.tsx`
- Send API: `~/lib/email.server.ts` (`sendEmail` → Inngest event `email/send` → `processEmail`)
- Provider switch: `EMAIL_PROVIDER` / `EMAIL_FROM` in `.env` (see README)
- Local preview: `pnpm email:dev` (React Email CLI on port 5000)

## Patterns

```typescript
import { sendEmail } from "~/lib/email.server";
import { SignupEmail } from "~/components/mails/signup-email";

await sendEmail({
  to: user.email,
  subject: "Welcome",
  react: <SignupEmail onboardingUrl={url} />,
});
```

Do not call Resend/SES directly from routes — go through `sendEmail` so delivery stays async and retryable via Inngest.

## Upstream skill

```sh
npx skills add resend/react-email -y -p --agent cursor
```
