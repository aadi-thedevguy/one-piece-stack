---
title: Privacy Policy
description: How One Piece Stack collects, uses, stores, and protects your personal and workspace data.
---

**Effective Date:** December 13, 2026  
**Last Updated:** December 13, 2026

This Privacy Policy explains how **One Piece Stack** ("we", "our", or "us") collects, uses, shares, and safeguards information when you visit our website, create an account, join or manage an organisation, subscribe to a paid plan, or interact with our services (collectively, the **"Services"**).

> **Summary:** We only collect the data needed to run authentication, multi-tenant workspaces, transactional emails, file uploads, billing, and optional first-party product analytics. We do not sell your personal data or serve third-party advertising trackers.

---

## 1. Information We Collect

### A. Account & Authentication Data
When you register, sign in, or configure security settings, we collect and store:
- **Profile details:** Name, username, email address, and optional profile avatar.
- **Credentials & security methods:** Hashed passwords, OAuth provider connection identifiers, Two-Factor Authentication (2FA/TOTP) secrets, verification codes, and WebAuthn **Passkey** public-key credentials.
- **Session data:** Encrypted session cookies used to keep you signed in securely across visits.

### B. Organisations & Workspace Data
One Piece Stack supports multi-tenant workspaces (**Organisations**):
- **Workspace metadata:** Organisation name, URL slug, optional support email, seat limits (`maxSeats`), and tenant-scoped role/permission configurations.
- **Membership & invitations:** Records linking users to organisations (`owner`, `org-admin`, `member` or customized tenant permissions), plus pending invite recipient emails, assigned roles, invitation tokens, and expiration timestamps.

### C. Billing & Subscription Data
Paid subscriptions and checkouts are handled through **Dodo Payments** (acting as our payment processor / Merchant of Record):
- We store subscription status, selected plan and billing interval, customer/subscription identifiers synced via Dodo Payments webhooks, and cancellation status.
- We do **not** store full payment card numbers or sensitive banking credentials on our servers; payment details are collected and processed directly by Dodo Payments.

### D. File Uploads & User Content
- Uploaded assets (such as user profile images) are stored in **S3-compatible object storage** (such as AWS S3 or Cloudflare R2) and served via configured image endpoints.
- Support requests and feedback submitted through our [Contact page](/contact) include your name, email address, and message body.

### E. Technical Logs, Analytics & Error Monitoring
- **Security & anti-abuse telemetry:** IP addresses, user-agent details, CSRF tokens, honeypot validation checks, and rate-limiting signals used to prevent spam and unauthorized access.
- **First-party product analytics (`Event` tracking):** We may record limited first-party events (such as sign-ups, logins, and subscription lifecycle events) containing event type, timestamp, optional `userId`, optional `organisationId`, and non-sensitive metadata. Event tracking is enabled by default and can be turned off platform-wide by a platform administrator in the admin dashboard.
- **Web analytics & monitoring:** Depending on deployment configuration, privacy-friendly Plausible analytics and **Sentry** error monitoring may collect aggregated page-view metrics or diagnostic stack traces to diagnose bugs and maintain uptime.

---

## 2. How We Use Your Information

| Purpose | Data Used |
| :--- | :--- |
| **Account access & security** | Email, username, password hash, OAuth connections, 2FA, passkeys, sessions |
| **Multi-tenant collaboration** | Organisation details, member roles/permissions, email invitations |
| **Billing & subscription lifecycle** | Plan tier, subscription status, Dodo Payments customer/webhook references |
| **Transactional communications** | Verification links, password resets, onboarding messages, workspace invites, support replies (sent via React Email + Resend/AWS SES and queued with Inngest) |
| **Product insights & reliability** | First-party `Event` analytics, rate-limiting logs, Sentry diagnostics |
| **Localization & UI preferences** | Selected language (`en`, `hi`, `fr`, `es`) and light/dark theme cookies |

---

## 3. Cookies & Local Preferences

We use strictly necessary and functional cookies for:
- **Authentication & CSRF security:** Maintaining verified login sessions and protecting form submissions.
- **Preferences:** Remembering your chosen theme (light/dark/system) and interface language (`en`, `hi`, `fr`, `es`).
- **Temporary flows:** Carrying one-time toast notifications and verification redirects.

See our [Cookie Policy](/cookie) for additional details on managing browser cookies.

---

## 4. How We Share Data

We do **not** sell or rent your personal data. We share data only with essential infrastructure and service subprocessors strictly necessary to deliver the Services:
- **Payment processing:** Dodo Payments (checkout, tax/invoicing, subscription lifecycle).
- **Email delivery & background workflows:** Resend / AWS SES and Inngest (transactional emails and async job execution).
- **Object storage & hosting:** S3-compatible storage (AWS S3 / Cloudflare R2) and database/runtime infrastructure providers.
- **Observability:** Sentry (when enabled) for application error reporting.
- **Workspace administrators:** Within an organisation you join, organisation owners or authorized administrators can view your membership, email, and role in that workspace.

We may also disclose information if required by applicable law, subpoena, or to protect the rights, safety, and security of users and the Services.

---

## 5. Data Retention & Security

- We retain account, organisation, and billing records for as long as your account remains active or as needed to provide the Services, comply with legal/tax obligations, resolve disputes, and enforce our [Terms of Service](/tos).
- We implement technical and organizational safeguards including encrypted transport (HTTPS/TLS), hashed passwords, CSRF verification, signed/httpOnly session cookies, and tenant-scoped authorization checks. No system can guarantee absolute security, so please keep your credentials, 2FA recovery methods, and passkeys secure.

---

## 6. Your Rights & Choices

Depending on your jurisdiction, you may have the right to access, correct, export, or request deletion of your personal data:
- **Profile & security settings:** Update your profile details, change your password/email, manage connected OAuth accounts, and configure 2FA or passkeys directly in your account settings.
- **Organisation control:** Leave an organisation, or—if you are an authorised workspace administrator—revoke pending invites or manage member access.
- **Analytics toggle:** Platform administrators can disable first-party event tracking at any time from the admin dashboard.
- **Data & deletion requests:** Email [email@adityakhare.com](mailto:email@adityakhare.com) or reach out via our [Contact page](/contact).

---

## 7. Changes to This Policy

We may update this Privacy Policy as we add features or as legal requirements evolve. When we make changes, we will update the **"Last Updated"** date above and, for material changes, provide reasonable notice through the Services or by email.

---

## 8. Contact Us

If you have questions about this Privacy Policy or how your data is handled:
- **Email:** [email@adityakhare.com](mailto:email@adityakhare.com)
- **Web:** [Contact Us](/contact)
