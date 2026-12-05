---
name: ops-aws-sdk
description: AWS SDK v3 usage for SES and S3-compatible storage in One Piece Stack
categories:
  - aws
  - ses
  - s3
  - r2
---

# One Piece Stack: AWS SDK v3

## When to use this skill

- Send mail via AWS SES
- Upload/sign objects (Cloudflare R2 or S3)
- Adjust AWS credentials / endpoints

## Repo map

- Email SES path: `~/lib/email.server.ts` (`@aws-sdk/client-ses`)
- Uploads: `~/lib/upload.server.ts` (`@aws-sdk/client-s3`, `@aws-sdk/lib-storage`, presigner)
- Env: AWS keys + R2/S3 bucket vars in `.env.example`

## Patterns

- Use modular v3 clients (`@aws-sdk/client-*`), not AWS SDK v2.
- R2 is S3-compatible — configure custom endpoint/credentials; code stays on S3 client APIs.
- Prefer existing helpers over new one-off SDK calls from routes.

## Upstream skill

```sh
npx skills add aws/agent-toolkit-for-aws/skills --skill aws-sdk-js-v3-usage -y -p --agent cursor
```
