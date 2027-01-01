# CareFlow on One Piece Stack

CareFlow clinic workflows run on One Piece Stack. Organisations, admin, roles, permissions, billing, and the MCP server come from the starter. Clinic onboarding, patient import, doctor schedules, booking, advance payments, the clinic dashboard, visit completion, and follow-ups are app-specific.

Production-ready SaaS Starter Kit with emphasis on Security and Scale so YOU can focus on your product and customers
(inspired by Epic Stack)

## What's in the box (well, stack)

- Built with [React Router](https://reactrouter.com/)
- Written in [TypeScript](https://typescriptlang.org)
- Primary Database of Choice - [PostgreSQL](https://postgresql.org)
- Secondary Database(optional) - [Redis](https://redis.io)
- Lightweight, performant server framework - [Hono](https://hono.dev)
- ORM - [Prisma v7](https://prisma.io)
- Send Transactional emails with [Resend](https://resend.com/) or [AWS SES](https://aws.amazon.com/ses/)
- Storing Assets in [Cloudflare R2](https://developers.cloudflare.com/r2/) (can easily be swapped out to AWS S3)
- Styling with [TailwindCSS](https://tailwindcss.com)
- Component Library - [ShadCN UI](https://ui.shadcn.com/)
- Deploys anywhere with [Docker](https://docker.com)
- Ultra Fast Code formatting and linting with [Biome](https://biomejs.dev/) and [Oxlint](https://oxc.rs)
- Git hooks for code quality & secret scanning - [Husky](https://typicode.github.io/husky/), [lint-staged](https://github.com/lint-staged/lint-staged), and [Gitleaks](https://github.com/gitleaks/gitleaks)
- Payment and Subscriptions with [Dodo Payments](https://dodopayments.com/)
- Error Tracking with [Sentry](https://sentry.io)
- Analytics - [Plausible](https://plausible.io)
- Domain, DDos Protection and CDN with [Cloudflare](https://www.cloudflare.com/)
- Async Processing *(Crons, Queues, AI Agent Workflows)* - [Inngest](https://inngest.com)

## Features

- Email/Password Auth with Email OTP, Google OAuth, 2FA (TOTP), Passkeys (WebAuthn), and Admin Dashboard with User Management.
- Organizations with tenant-scoped Owner / Admin / Member RBAC, invites, and an optional seat model.
- Superadmin analytics shell for platform-wide insights (`/superadmin/dashboard`).
- Internationalisation with a footer language switcher (`en` / `hi` / `fr` / `es`).
- Markdown / MDX content pages under `content/articles` with Copy as Markdown and `llms.txt` / `llms-full.txt`.
- Offline-friendly local services via Docker Compose (Postgres, Redis, Garage S3, Mailtrap Local).
- React Email templates with preview server (`pnpm email:dev`) and Inngest background delivery.
- Customizable Copywriting Components and Pages like Privacy Policy, Terms of Service, Cookie Policy, Contact, Testimonials, Product Demo, Pricing, FAQ, etc.
- Health check route (`/resources/healthcheck`)
- Dark Mode Support
- CSRF Protection and Honeypot
- Caching and Rate-Limiting

## Service Configuration

One Piece Stack integrates with several external services for storage, payments, monitoring, analytics and background processing. Most integrations only require creating an account and adding the appropriate credentials to your `.env` file.

### Object Storage — Cloudflare R2

[Cloudflare R2](https://developers.cloudflare.com/r2/) is the default object storage provider for storing uploaded files and other application assets.

R2 implements an S3-compatible API, allowing the application to use the AWS S3 SDK while storing files in Cloudflare R2.

Create an R2 bucket and generate API credentials:

* [Cloudflare — Get Started with R2](https://developers.cloudflare.com/r2/get-started/)
* [Cloudflare — R2 API Tokens](https://developers.cloudflare.com/r2/api/tokens/)
* [Cloudflare — S3 API Compatibility](https://developers.cloudflare.com/r2/api/s3/api/)


Because the storage implementation uses the S3 API, Cloudflare R2 can be replaced with AWS S3 or another S3-compatible storage provider with minimal changes.

### Email — Resend, AWS SES, & Local Mailtrap

All transactional emails are rendered with [React Email](https://react.email/) and queued asynchronously via Inngest (`email/send` in `app/lib/email.server.ts`). Select the delivery provider using `EMAIL_PROVIDER` in `.env`:

- **Local development (`EMAIL_PROVIDER=mailtrap`):** Default in `.env.example`. Sends via SMTP to the `mailtrap-local` Docker service (`SMTP_HOST=127.0.0.1`, `SMTP_PORT=3535`) with a local inbox UI at `http://127.0.0.1:3550`.
- **Production (`EMAIL_PROVIDER=resend` or `ses`):** Sends through Resend or AWS SES.

Before sending emails with Resend, add and verify your sending domain by configuring the required DNS records:

Official setup guides:

* [Resend — Managing Domains](https://resend.com/docs/dashboard/domains/introduction)
* [Resend — API Keys](https://resend.com/docs/dashboard/api-keys/introduction)
* [Resend — Documentation](https://resend.com/docs/introduction)

Once your domain is verified, make sure `EMAIL_FROM` uses an address from your verified domain.

#### Using AWS SES

To use AWS SES instead, simply change the email provider:

```sh
EMAIL_PROVIDER=ses
EMAIL_FROM=noreply@yourdomain.com
```

AWS SES uses the AWS credentials already configured in your `.env`:

```sh
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
AWS_REGION=...
```
The rest of the application uses the same email interface regardless of the selected provider.

Before sending emails, you'll need to configure Amazon SES and verify the domain or email address used by `EMAIL_FROM`.

Official setup guides:

* [AWS — Getting Started with Amazon SES](https://docs.aws.amazon.com/ses/latest/dg/getting-started.html)
* [AWS — Creating and Verifying Identities](https://docs.aws.amazon.com/ses/latest/dg/creating-identities.html)

New AWS SES accounts start in the **SES sandbox**. While your account is in the sandbox, you can only send emails to verified recipients and are subject to lower sending limits. Request production access from AWS before using SES for production email delivery.

Once your SES account and sending identity are configured, no application code needs to be changed.

**NOTE:** If you only intent to use Resend for Emails, you can safely uninstall the `@aws-sdk/client-ses` package.

### Payments — Dodo Payments

[Dodo Payments](https://dodopayments.com/) is used for checkout sessions, subscriptions, and payment webhooks.

> **Important:** Dodo Payments is **not mocked locally**—checkout, product seeding, and webhook verification talk directly to Dodo Payments (`test_mode` in `app/lib/payment.server.ts`). You must provide valid test-mode credentials in `.env` to run payment flows or seed payment plans.

Required `.env` variables:

```sh
DODO_PAYMENTS_API_KEY=your_dodo_test_api_key
DODO_PAYMENTS_WEBHOOK_SECRET=your_dodo_webhook_signing_secret
```

- `DODO_PAYMENTS_API_KEY`: Required for `/plans` checkout, subscription cancellation, and `pnpm db:seed` (seeding creates/syncs products and the demo customer in Dodo Payments; an invalid or expired key will cause a `401` error during seeding).
- `DODO_PAYMENTS_WEBHOOK_SECRET`: Used by `POST /resources/webhook/payment` (`app/routes/resources/webhook.payment.tsx`) to verify incoming webhook signatures via `standardwebhooks`.

#### Testing Dodo Webhooks Locally (ngrok)

Because Dodo Payments needs a public HTTPS URL to deliver webhook events to your machine, expose your local server with a tunnel such as [ngrok](https://ngrok.com/docs/getting-started/) (see [ngrok Quickstart](https://ngrok.com/docs/getting-started/)):

1. Start your local app (with Inngest) on port `3000`:
   ```sh
   # or run `pnpm dev` and `pnpm dev:inngest` in separate terminals
   ```
2. In another terminal, start an ngrok tunnel to port `3000`:
   ```sh
   ngrok http 3000
   ```
3. Copy the HTTPS forwarding URL printed by ngrok (for example, `https://abc123.ngrok-free.app`).
4. In the **Dodo Payments Dashboard (Test Mode) → Developer → Webhooks**, create a webhook endpoint pointing to:
   ```text
   https://<your-ngrok-domain>/resources/webhook/payment
   ```
   Subscribe to: `subscription.created`, `subscription.updated`, `subscription.plan_changed`, and `subscription.cancelled`.
5. Copy the webhook signing secret into `DODO_PAYMENTS_WEBHOOK_SECRET` in `.env` and restart the dev server.
6. Trigger a test checkout from `/plans` — Dodo will send signed events through ngrok to `/resources/webhook/payment`, updating the `Subscription` table and queuing confirmation emails via Inngest.

Setup and integration guides:

* [Dodo Payments — Documentation](https://docs.dodopayments.com/)
* [Dodo Payments — API Reference](https://docs.dodopayments.com/api-reference/introduction)
* [Dodo Payments — Webhooks](https://docs.dodopayments.com/developer-resources/webhooks/introduction)
* [ngrok — Getting Started](https://ngrok.com/docs/getting-started/)

Make sure your webhook endpoint and webhook secret are correctly configured before accepting production payments.

### Authentication — Google OAuth

Email/password authentication works without an external OAuth provider. Google authentication requires creating OAuth credentials in Google Cloud.

Setup guides:

* [Google — OAuth 2.0](https://developers.google.com/identity/protocols/oauth2)
* [Google Cloud — Create OAuth Credentials](https://developers.google.com/identity/protocols/oauth2/web-server#creatingcred)

Make sure the authorized redirect URI configured in Google Cloud matches the callback URL used by your application.

### Error Tracking — Sentry

[Sentry](https://sentry.io/) provides production error tracking and application monitoring.

Create a Sentry project and add its DSN to our `.env` file:

Setup guides:

* [Sentry — JavaScript Documentation](https://docs.sentry.io/platforms/javascript/)
* [Sentry — React Router](https://docs.sentry.io/platforms/javascript/guides/react-router/)

### Analytics — Plausible

[Plausible](https://plausible.io/) provides lightweight, privacy-friendly *open-source* web analytics without adding a large analytics SDK to your application.

Add your website to Plausible and configure the application with your domain.

Setup guides:

* [Plausible — Getting Started](https://plausible.io/docs/plausible-script)
* [Plausible — Documentation](https://plausible.io/docs)

### Background Jobs & Workflows — Inngest

[Inngest](https://www.inngest.com/) handles asynchronous and durable background processing.

The stack uses it for workloads such as:

* Transactional email processing
* Scheduled jobs and cron tasks
* Background queues
* Long-running workflows
* AI agent workflows

Setup guides:

* [Inngest — Getting Started](https://www.inngest.com/docs/getting-started)
* [Inngest — Functions](https://www.inngest.com/docs/features/inngest-functions)
* [Inngest — Scheduled Functions](https://www.inngest.com/docs/guides/scheduled-functions)

For local development, run the Inngest Dev Server alongside your application when working with background functions.

### Database — PostgreSQL

[PostgreSQL](https://www.postgresql.org/) is the primary database, with [Prisma](https://www.prisma.io/) providing the ORM and database tooling.


Useful documentation:

* [PostgreSQL — Documentation](https://www.postgresql.org/docs/)
* [Prisma — PostgreSQL](https://www.prisma.io/docs/orm/overview/databases/postgresql)
* [Prisma — Migrations](https://www.prisma.io/docs/orm/prisma-migrate)

A local PostgreSQL instance is included in the Docker Compose development setup.

### Caching & Rate Limiting — Redis

[Redis](https://redis.io/) is an optional secondary datastore used for caching and rate limiting.

The application can run without Redis when features depending on it are not enabled.

### Domain, DNS & CDN — Cloudflare

[Cloudflare](https://www.cloudflare.com/) is recommended for DNS management, CDN, TLS, and DDoS protection.

Setup guides:

* [Cloudflare — Get Started](https://developers.cloudflare.com/fundamentals/get-started/)
* [Cloudflare — DNS](https://developers.cloudflare.com/dns/)
* [Cloudflare — SSL/TLS](https://developers.cloudflare.com/ssl/)
* [Cloudflare — DDoS Protection](https://developers.cloudflare.com/ddos-protection/)


## Development

### 1. Clone the Project Repository

```sh
git clone https://github.com/aadi-thedevguy/one-piece-stack.git
```

Install dependencies:

```sh
pnpm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in required secrets (`SESSION_SECRET`, `HONEYPOT_SECRET`, `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_SECRET`, etc.):

```sh
cp .env.example .env
```

### 3. Run Setup & Start Services in Order

Follow this order on your first run (or whenever you reset your environment):

1. **Start local Docker backing services** (Postgres, Redis, Garage S3, Mailtrap Local):
   ```sh
   pnpm dev:offline
   ```
   > Note: `server` is commented out in `docker-compose.yaml` so port `3000` stays free for running the app locally without Docker. Uncomment it only if you want to run the app container inside Docker.

2. **Generate Prisma client, push schema, and seed the database:**
   ```sh
   pnpm db:generate
   pnpm db:push
   pnpm db:seed
   ```
   > Note: `pnpm db:seed` requires Postgres (`pnpm dev:offline`) to be running, plus a valid test-mode `DODO_PAYMENTS_API_KEY` for plan/customer creation.

3. **Start the dev environment:**

   If you prefer running only the essential runtime processes manually in separate terminals:
   
   ```sh
   # Terminal 1: Offline Services (Postgres, Redis, S3, Mailtrap)
   pnpm dev:offline

   # Terminal 2: Inngest Dev Server (required for email sending & background jobs)
   pnpm dev:inngest

   # Terminal 3: React Router app server
   pnpm dev
   ```

4. **(Optional) Start ngrok for Dodo Payments webhooks:**
   ```sh
   ngrok http 3000
   ```
   See [Payments — Dodo Payments](#payments--dodo-payments) for webhook URL setup.

### Scripts Reference

#### Essential Scripts (Setup & Runtime)

| Script | Purpose | When to run |
| --- | --- | --- |
| `pnpm dev:offline` | Starts Postgres, Redis, Garage, and Mailtrap Local containers | Before `db:push`/`db:seed` or running the app locally |
| `pnpm db:generate` | Generates the Prisma v7 client into `prisma/generated` | After cloning or changing `prisma/schema.prisma` |
| `pnpm db:push` | Pushes `prisma/schema.prisma` to PostgreSQL | After `dev:offline` and on schema changes |
| `pnpm db:seed` | Seeds roles, permissions, users, demo org, and plans | After `db:push` (requires valid `DODO_PAYMENTS_API_KEY` for plans) |
| `pnpm dev` | Starts the React Router + Hono dev server (`http://localhost:3000`) | During local development |
| `pnpm dev:inngest` | Starts the Inngest Dev Server (`http://localhost:3000/api/inngest`) | Alongside `pnpm dev` so queued emails & jobs execute |
| `pnpm build` | Builds the production React Router + server bundle | Before production start / deploy |
| `pnpm start` | Starts the built production server with Sentry instrumentation | Production runtime |

#### Optional / Developer Tooling Scripts

| Script | Purpose |
| --- | --- |
| `pnpm email:dev` | Opens the React Email visual template preview server on port `5000` (optional; Mailtrap Local handles actual SMTP capture) |
| `pnpm db:studio` | Opens Prisma Studio UI to browse/edit database records |
| `pnpm db:migrate` | Resets migrations (`prisma migrate reset`) |
| `pnpm check` | Runs Ultracite / Biome lint & format checks |
| `pnpm fix` | Auto-fixes formatting and lint issues via Ultracite |
| `pnpm typecheck` | Runs `react-router typegen && tsc` |

To build and run using Docker:

```bash
# Build production image
docker build -f Dockerfile -t my-app .

# Run the container
docker run -p 3000:3000 my-app
```

### Offline / local services

Checkout our [Local Services Guide](docs/local-services.md) for details.

### Internationalisation

- Dictionaries live under `app/locales/` in scopes `shared`, `marketing`, and `saas`.
- Supported locales: `en` (English), `hi` (हिन्दी), `fr` (Français), `es` (Español) (`SUPPORTED_LOCALES` in `app/locales/index.ts`).
- Footer switcher: `app/components/layout/locale-switch.tsx` (rendered in `app/components/layout/footer.tsx` via `app/root.tsx`) posts to `/resources/locale-switch` and persists via cookie (`app/lib/locale.server.ts`).
- In components, use `useTranslation(scope)` from `app/lib/i18n.ts`.

**Adding a locale**

1. Add the code to `SUPPORTED_LOCALES` and `localeLabels`.
2. Create `app/locales/{shared,marketing,saas}/<code>.ts` with the same keys as English.
3. Register the catalogs in `app/locales/index.ts`.
4. Confirm the footer language dropdown lists the new label.

### Markdown content pages

1. Drop `.md` / `.mdx` files in `content/articles/` (slug = filename without extension). Optional YAML frontmatter: `title`, `description`.
2. Build-time loader: `app/lib/content/articles.ts` (`import.meta.glob`, eager raw).
3. Route: `/articles/:slug` → `app/routes/_marketing/articles/$slug.tsx` with `ArticlePage` + **Copy as Markdown** (`app/components/content/copy-page-menu.tsx`).
4. LLM-friendly indexes: `/llms.txt` and `/llms-full.txt` under `app/routes/_seo/`.

Replace hard-coded legal/marketing copy with articles when you want a single markdown source of truth.

### Agent skills / AGENTS.md

- Root [AGENTS.md](AGENTS.md) holds Ultracite rules plus One Piece Stack agent guidance.
- Project skills: `docs/skills/` — start at [docs/skills/README.md](docs/skills/README.md).
- Core mirrors of Epic Stack patterns: `ops-auth`, `ops-database`, `ops-routing`, `ops-testing`, `ops-product-ux`, etc.
- Optional upstream installs via `npx skills add …` (Hono, Prisma, React Email, Dodo, Sentry, AWS SDK) — lockfile: `skills-lock.json`; curated copies live under `.agents/skills/`.

Prefer repo skills for day-to-day edits; install vendor skills when you need deeper upstream docs.

### React Email preview

Transactional templates live in `app/components/mails/`. Preview them in the browser:

```sh
pnpm email:dev
# → http://localhost:5000 (--dir ./app/components/mails)
```

Templates export `PreviewProps` for sample data in the CLI. Mailtrap Local catches SMTP in offline mode (`http://127.0.0.1:3550`); React Email preview is optional for layout/content review and does not replace Mailtrap or Inngest.

### Organizations (RBAC) & Superadmin

**Organizations & Roles:**

- Every user belongs to at most **one** organisation (`OrganisationMember.userId` is unique). Users who sign up with a pending email invite skip personal workspace creation and join the invited organisation directly.
- Each organisation has **one Owner** (`owner`) who manages org users on `/admin/dashboard` (strictly scoped to their own organisation) and manages team invites, custom roles, and permissions on `/organisation/$slug/dashboard`.
- Custom roles can be created inside `/organisation/$slug/dashboard` and assigned any combination of organisation (`organisation`, `member`, `role`, `invite`) and `note` permissions (`own` / `any`).
- **Adding permissions for a new DB entity:** Check existing `Permission` rows (`@@unique([action, entity, access])`) in `prisma/seed.ts` first. If the entity already exists (such as `note` or `user`), reuse it via `upsert` instead of creating duplicate entities. For a brand-new model/entity, add its name to `entities` in `prisma/seed.ts` and (if editable in org RBAC) `ensureOrganisationPermissions()` in `app/lib/organisation.server.ts`.
- **Plans, Seats & 15-Day Trial:** New organisations start on the **Free** plan (**3 seats**, **15-day** trial). Paid tiers unlock **Starter (10 seats)** and **Premium (20 seats)**. After day 13 without an active paid subscription, the Inngest cron (`sendTrialExpiryReminders`) emails the owner daily; once expired, middleware (`requireActivePlanMiddleware`) redirects the owner and all members to `/plans`.

**Superadmin:**

- The sole platform-wide role (`scope = "platform"`, `name = "superadmin"` — for the app owner/developer), distinct from tenant organisation owners.
- Accesses `/superadmin/dashboard` (product analytics grouped by organisation, user journey `Event` feed with `userRole` + `organisationId`, and the global event tracking toggle) and `/superadmin/organizations` (with full cross-organisation access to any `/organisation/$slug/*`).
- Gate platform analytics with `userIsSuperadmin` (`superadmin` role or email listed in `SUPERADMIN_EMAILS`).

## Deployment

The containerized application of the One Piece Stack can be deployed to any platform that supports Docker, including:

- AWS ECS
- Google Cloud Run
- Azure Container Apps
- Digital Ocean App Platform
- Fly.io
- Railway

### Type Checking

This project uses TypeScript. It's recommended to get TypeScript set up for your editor to get a really great in-editor experience with type checking and auto-complete. To run type checking across the whole project, run `pnpm typecheck`.

### Linting

This project uses Oxlint for linting. That is configured in `.oxlintrc.json`.

### Formatting

We use [Biome](https://biomejs.dev/) for auto-formatting in this project. It's recommended to install an editor plugin (like the [VSCode Biome Plugin](https://marketplace.visualstudio.com/items?itemName=biomejs.biome) to get auto-formatting on save.

<hr />

## Guidelines for Copywriting

The included marketing components are designed to help turn a new product into a clear, credible landing page without requiring you to start from scratch.

Treat the default copy as a framework. Replace examples, claims, metrics, screenshots, testimonials, and social proof with information that accurately represents your product.

### Call to Action (CTA)

Every primary CTA should clearly communicate what the user gets by taking the next step.

A CTA card should include:

1. **Headline** — A short, compelling reason to take action.
2. **Supporting copy** — Explain the immediate benefit or outcome.
3. **Action-oriented button** — Prefer specific outcomes such as "Create your first invoice", "Start your 7-day trial", or "Save on processing fees" over generic labels like "Submit".
4. **Social proof** — When available, show a real and verifiable signal such as customers served, GitHub stars, reviews, testimonials, or community members.
5. **Destination** — Link directly to the most relevant signup, onboarding, checkout, or dashboard page.

Keep the CTA focused on one primary action. Avoid competing buttons unless there is a meaningful secondary path.

### Why This Product?

Answer the question every potential customer has:

> Why should I use this instead of what I already have?

This section should establish:

1. **The problem** — Clearly describe the problem your target customer experiences.
2. **The cost of the problem** — Explain why it matters in terms of time, money, complexity, risk, or lost opportunity.
3. **Existing alternatives** — Explain how people solve the problem today and where those approaches fall short.
4. **Your advantage** — Show specifically how your product provides a better outcome.

This can be presented as a problem-versus-solution comparison, a concise feature/benefit list, or a visual comparison with existing alternatives.

Avoid vague claims such as "10x better" unless you can substantiate them.

### Product Demo

Show users how the product works instead of relying entirely on descriptive copy.

For multi-step workflows, use an interactive step-by-step component where selecting a step updates the accompanying product preview.

For example:

1. Create an invoice
2. Add a customer
3. Send the invoice
4. Receive payment

The corresponding UI preview should update as the user moves through each step.

Use real product screenshots whenever possible. The goal is to help a visitor understand the core workflow before creating an account.

### Value Proposition

Your value proposition should communicate the outcome of using the product, not simply list its features.

Prefer:

> Get invoices paid without manually following up with every customer.

Over:

> Automated invoice reminder system.

Use visual components where they make the benefit easier to understand, including:

* Before-and-after workflows
* Problem → Solution diagrams
* Interactive product previews
* Real product screenshots
* Comparisons with existing workflows

Where appropriate, support the problem with credible external evidence such as public discussions, industry research, customer interviews, reviews, or published articles.

Never fabricate testimonials, customer counts, reviews, screenshots, tweets, Reddit posts, or other forms of social proof.

### Social Proof

Use social proof to reduce uncertainty, not simply to decorate the page.

Good sources include:

* Customer testimonials
* Verified reviews
* GitHub stars and contributors
* Public community discussions
* Usage statistics
* Case studies
* Customer logos, when you have permission to display them

Prefer specific evidence over generic claims.

### Pricing

Avoid defaulting to a permanently free plan unless it is an intentional part of the product's growth strategy.

For paid SaaS products, consider:

* Free credits
* Usage allowances
* Time-limited trials such as 7 or 14 days
* Money-back guarantees where appropriate
* Paid plans aligned with customer value

Price according to the problem being solved and the value delivered.

A **painkiller** solves an urgent, expensive, or recurring problem and can generally support stronger pricing.

A **vitamin** provides incremental improvement or convenience and usually needs a lower-friction price or stronger habit-forming value.

Pricing should ultimately be validated with real customers rather than determined solely from competitor pricing.

### Design & Motion

Keep the interface focused.

Do not add animations simply because they look impressive in isolation. Motion should help communicate state, hierarchy, navigation, or product behavior.

Prefer:

* Fast page loads
* Clear typography
* Strong information hierarchy
* Responsive layouts
* Accessible interactions
* Subtle transitions
* Dark mode when appropriate

Avoid unnecessary animations, oversized effects, and visual elements that distract from understanding the product.

**Minimal by default. Add complexity only when it improves the experience.**

