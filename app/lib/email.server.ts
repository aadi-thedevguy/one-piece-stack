import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";
import nodemailer from "nodemailer";
import type { ReactElement } from "react";
import { render } from "react-email";
import { z } from "zod";
import { inngest } from "~/lib/inngest.server";

const resendErrorSchema = z.union([
  z.object({
    name: z.string(),
    message: z.string(),
    statusCode: z.number(),
  }),
  z.object({
    name: z.literal("UnknownError"),
    message: z.literal("Unknown Error"),
    statusCode: z.literal(500),
    cause: z.any(),
  }),
]);

type ResendError = z.infer<typeof resendErrorSchema>;

const resendSuccessSchema = z.object({
  id: z.string(),
});

const sesErrorSchema = z.object({
  name: z.string(),
  message: z.string(),
  statusCode: z.number(),
  cause: z.any().optional(),
});

type SesError = z.infer<typeof sesErrorSchema>;

const sesSuccessSchema = z.object({
  MessageId: z.string(),
});

export async function sendEmail({
  react,
  replyTo,
  ...options
}: {
  to: string;
  subject: string;
  replyTo?: string;
} & (
  | { html: string; text: string; react?: never }
  | { react: ReactElement; html?: never; text?: never }
)) {
  const from = process.env.EMAIL_FROM;

  const email = {
    from,
    ...(replyTo ? { replyTo } : {}),
    ...options,
    ...(react ? await renderReactEmail(react) : null),
  };

  try {
    await inngest.send({
      name: "email/send",
      data: email,
    });

    return {
      status: "success",
      data: { id: "queued" },
    } as const;
  } catch (error) {
    return {
      status: "error",
      error: {
        name: error instanceof Error ? error.name : "UnknownError",
        message: error instanceof Error ? error.message : "Unknown Error",
        statusCode: 500,
      },
    } as const;
  }
}

export async function processEmail(email: Record<string, any>) {
  switch (process.env.EMAIL_PROVIDER) {
    case "resend":
      return processEmailWithResend(email);

    case "ses":
      return processEmailWithSes(email);

    case "mailtrap":
      return processEmailWithMailtrap(email);

    default:
      return processEmailWithResend(email);
  }
}

async function processEmailWithResend(email: Record<string, any>) {
  const { replyTo, ...rest } = email;
  const payload = {
    ...rest,
    ...(replyTo ? { reply_to: replyTo } : {}),
  };

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    body: JSON.stringify(payload),
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
  });

  const data = await response.json();
  const parsedData = resendSuccessSchema.safeParse(data);

  if (response.ok && parsedData.success) {
    return {
      status: "success",
      data: parsedData.data,
    } as const;
  }

  const parseResult = resendErrorSchema.safeParse(data);

  if (parseResult.success) {
    return {
      status: "error",
      error: parseResult.data,
    } as const;
  }

  return {
    status: "error",
    error: {
      name: "UnknownError",
      message: "Unknown Error",
      statusCode: 500,
      cause: data,
    } satisfies ResendError,
  } as const;
}

async function processEmailWithSes(email: Record<string, any>) {
  const { to, from, subject, html, text, replyTo } = email;

  const command = new SendEmailCommand({
    Source: from,
    Destination: {
      ToAddresses: [to],
    },
    ...(replyTo ? { ReplyToAddresses: [replyTo] } : {}),
    Message: {
      Subject: {
        Data: subject,
        Charset: "UTF-8",
      },
      Body: {
        Html: {
          Data: html,
          Charset: "UTF-8",
        },
        Text: {
          Data: text,
          Charset: "UTF-8",
        },
      },
    },
  });

  try {
    const response = await getSesClient().send(command);
    const parsedData = sesSuccessSchema.safeParse(response);

    if (parsedData.success) {
      return {
        status: "success",
        data: parsedData.data,
      } as const;
    }

    return {
      status: "error",
      error: {
        name: "UnknownError",
        message: "Unknown Error",
        statusCode: 500,
        cause: response,
      } satisfies SesError,
    } as const;
  } catch (error) {
    return {
      status: "error",
      error: {
        name: error instanceof Error ? error.name : "UnknownError",
        message: error instanceof Error ? error.message : "Unknown Error",
        statusCode: 500,
        cause: error,
      } satisfies SesError,
    } as const;
  }
}

let sesClient: SESClient | null = null;

function getSesClient() {
  if (!sesClient) {
    sesClient = new SESClient({
      region: process.env.AWS_REGION,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      },
    });
  }
  return sesClient;
}

/** Local SMTP via Mailtrap Local (see docker-compose `mailtrap-local`). */
async function processEmailWithMailtrap(email: Record<string, any>) {
  const { to, from, subject, html, text, replyTo } = email;
  const host = process.env.SMTP_HOST ?? "127.0.0.1";
  const port = Number(process.env.SMTP_PORT ?? "3535");

  const transport = nodemailer.createTransport({
    host,
    port,
    secure: false,
    ...(process.env.NODE_ENV === "production"
      ? {}
      : { tls: { rejectUnauthorized: false } }),
  });

  try {
    const info = await transport.sendMail({
      from,
      to,
      subject,
      html,
      text,
      ...(replyTo ? { replyTo } : {}),
    });

    return {
      status: "success",
      data: { id: info.messageId },
    } as const;
  } catch (error) {
    return {
      status: "error",
      error: {
        name: error instanceof Error ? error.name : "UnknownError",
        message: error instanceof Error ? error.message : "Unknown Error",
        statusCode: 500,
        cause: error,
      },
    } as const;
  }
}

async function renderReactEmail(react: ReactElement) {
  const [html, text] = await Promise.all([
    render(react, { pretty: true }),
    render(react, { plainText: true, pretty: true }),
  ]);

  return { html, text };
}
