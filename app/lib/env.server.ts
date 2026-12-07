import { z } from "zod";

const schema = z
  .object({
    NODE_ENV: z
      .enum(["production", "development"] as const)
      .default("development"),
    DATABASE_URL: z.string(),
    SERVER_URL: z.string(),
    CORS_ORIGIN: z.string(),
    SESSION_SECRET: z.string(),
    HONEYPOT_SECRET: z.string(),
    REDIS_URL: z.string().optional(),
    // Empty/unset in development skips Sentry (see entry.*.tsx / instrument.server.ts)
    SENTRY_DSN: z.string().optional(),

    EMAIL_PROVIDER: z
      .enum(["resend", "ses", "mailtrap"] as const)
      .default("resend"),
    EMAIL_FROM: z.string(),
    // Optional support inbox for /contact. Falls back to first admin, then EMAIL_FROM.
    // Empty string from .env must not fail startup.
    SUPPORT_EMAIL: z.preprocess(
      (value) =>
        typeof value === "string" && value.trim() === "" ? undefined : value,
      z.string().email().optional()
    ),
    RESEND_API_KEY: z.string().optional(),
    // Used when EMAIL_PROVIDER=mailtrap (defaults: 127.0.0.1:3535 — Mailtrap Local)
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.string().optional(),

    GOOGLE_CLIENT_ID: z.string().default("GOOGLE_CLIENT_ID"),
    GOOGLE_CLIENT_SECRET: z.string().default("GOOGLE_CLIENT_SECRET"),
    DODO_PAYMENTS_API_KEY: z.string(),
    DODO_PAYMENTS_WEBHOOK_SECRET: z.string(),
    ALLOW_INDEXING: z.enum(["true", "false"]).optional(),

    // Analytics — leave empty in development to skip the Plausible script
    PLAUSIBLE_SCRIPT_URL: z.string().optional(),

    // Object Storage Configuration
    AWS_ACCESS_KEY_ID: z.string(),
    AWS_SECRET_ACCESS_KEY: z.string(),
    AWS_REGION: z.string(),
    AWS_ENDPOINT_URL_S3: z.string().url(),
    BUCKET_NAME: z.string(),
    // Set true for Garage / other path-style S3 endpoints in local offline mode
    AWS_S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.EMAIL_PROVIDER === "resend" && !env.RESEND_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["RESEND_API_KEY"],
        message: "RESEND_API_KEY is required when EMAIL_PROVIDER is resend",
      });
    }
  });

declare global {
  // biome-ignore lint/style/noNamespace: Merging with NodeJS.ProcessEnv
  namespace NodeJS {
    interface ProcessEnv extends z.infer<typeof schema> {}
  }
}

export function init() {
  const parsed = schema.safeParse(process.env);

  if (parsed.success === false) {
    console.error(
      "❌ Invalid environment variables:",
      parsed.error.flatten().fieldErrors
    );

    throw new Error("Invalid environment variables");
  }
}

/**
 * This is used in both `entry.server.ts` and `root.tsx` to ensure that
 * the environment variables are set and globally available before the app is
 * started.
 *
 * NOTE: Do *not* add any environment variables in here that you do not wish to
 * be included in the client.
 * @returns all public ENV variables
 */
export function getEnv() {
  return {
    MODE: process.env.NODE_ENV,
    SENTRY_DSN: process.env.SENTRY_DSN,
    ALLOW_INDEXING: process.env.ALLOW_INDEXING,
    SERVER_URL: process.env.SERVER_URL,
    PLAUSIBLE_SCRIPT_URL: process.env.PLAUSIBLE_SCRIPT_URL,
  };
}

type ENV = ReturnType<typeof getEnv>;

declare global {
  var ENV: ENV;
  interface Window {
    ENV: ENV;
  }
}
