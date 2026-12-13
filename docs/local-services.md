# Local services (offline mode)

Run every production dependency locally with Docker Compose. Plausible and Sentry stay off when their env vars are empty. Inngest uses the existing CLI (`pnpm dev:inngest`) — no container required.

## Boot the stack

```sh
# Infra only (postgres, redis, garage, mailtrap-local) — recommended for `pnpm dev`
pnpm dev:offline

# Or explicitly:
docker compose up -d postgres redis garage mailtrap-local
```

Copy `.env.example` → `.env` (already pointed at these local services).

Then in separate terminals:

```sh
pnpm dev
pnpm dev:inngest   # INNGEST_DEV=1; talks to http://localhost:3000/api/inngest
```

| Service         | Ports                      | Notes                                         |
| --------------- | -------------------------- | --------------------------------------------- |
| Postgres        | `5432`                     | `admin` / `admin` / `one-piece-db`            |
| Redis           | `6379`                     | Optional cache / rate limits                  |
| Garage          | `3900` S3, `3903` admin UI | Config: `docker/garage/garage.toml`           |
| Mailtrap Local  | `3535` SMTP, `3550` UI/API | Inbox: http://127.0.0.1:3550                  |
| Inngest         | CLI (not Docker)           | `pnpm dev:inngest`                            |

## Garage (S3-compatible)

Garage v2.6+ is a **single** container (S3 API + built-in admin UI). Config lives at `docker/garage/garage.toml`.

Compose starts Garage with `--single-node --default-bucket`, which creates:

| Setting              | Local default                                                          |
| -------------------- | ---------------------------------------------------------------------- |
| Access key           | `GK0123456789abcdef0123456789abcdef`                                   |
| Secret key           | `0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef`     |
| Bucket               | `one-piece`                                                            |
| Endpoint             | `http://127.0.0.1:3900`                                                |
| Region               | `garage`                                                               |

These match `.env.example` (`AWS_*`, `BUCKET_NAME`, `AWS_S3_FORCE_PATH_STYLE=true`).

### Admin UI / manual bucket + keys

1. Open http://localhost:3903
2. Sign in with `admin_token` from `docker/garage/garage.toml` (`local-garage-admin-token`)
3. Create a bucket and key if you are not using the compose defaults

Or via CLI inside the container:

```sh
docker exec garage /garage status
docker exec garage /garage bucket list
docker exec garage /garage key list
```

Manual setup (if you omit `--default-bucket`):

```sh
docker exec garage /garage bucket create one-piece
docker exec garage /garage key create local-app-key
docker exec garage /garage bucket allow --read --write --owner one-piece --key local-app-key
```

Copy the printed Key ID / secret into `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`.

Official quick start: https://garagehq.deuxfleurs.fr/documentation/quick-start/

## Email (Mailtrap Local)

Inspired by [epic-stack-with-mailtrap-local](https://github.com/tsokolovs/epic-stack-with-mailtrap-local).

Set `EMAIL_PROVIDER=mailtrap` (development). The app sends over SMTP to [Mailtrap Local](https://github.com/mailtrap/mailtrap-local) instead of Resend/SES.

- SMTP: `SMTP_HOST=127.0.0.1`, `SMTP_PORT=3535`
- Web UI + JSON API: http://127.0.0.1:3550 (rendered HTML, headers, HTML client-compatibility check)

Without Docker you can also run the binary:

```sh
brew tap mailtrap/local
brew install mailtrap-local
brew services start mailtrap-local
```

Production keeps `EMAIL_PROVIDER=resend` or `ses` — Mailtrap Local is local-only.

## Plausible & Sentry

| Var                    | Dev behavior                                      |
| ---------------------- | ------------------------------------------------- |
| `PLAUSIBLE_SCRIPT_URL` | Empty → Plausible script not injected             |
| `SENTRY_DSN`           | Empty → Sentry stays disabled (already skipped outside production) |

Set both only when you want those services active.

## Scripts

| Script             | Purpose                                                                 |
| ------------------ | ----------------------------------------------------------------------- |
| `pnpm dev:offline` | `docker compose up -d postgres redis garage mailtrap-local` (essential) |
| `pnpm dev:inngest` | Inngest Dev Server CLI (essential for emails / background jobs)         |
| `pnpm email:dev`   | React Email preview on `:5000` (optional; separate from Mailtrap SMTP)  |
