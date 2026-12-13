import { invariantResponse } from "@epic-web/invariant";
import { LockClosedIcon } from "@radix-ui/react-icons";
import { startRegistration } from "@simplewebauthn/browser";
import { formatDistanceToNow } from "date-fns";
import { Shield, ShieldCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import { Form, useRevalidator } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { z } from "zod";
import { Button } from "~/components/ui/button";
import { userIdContext } from "~/context.js";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import type { Route } from "./+types/passkeys.ts";

export const handle = {
  breadcrumb: (
    <div className="flex items-center gap-2">
      <Shield className="h-4 w-4" />
      <span>Passkeys</span>
    </div>
  ),
};

export async function loader({ context }: Route.LoaderArgs) {
  const userId = context.get(userIdContext) as string;
  invariantResponse(Boolean(userId), "Unauthorized", { status: 401 });

  const passkeys = await prisma.passkey.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      deviceType: true,
      createdAt: true,
    },
  });
  return { passkeys };
}

export async function action({ request, context }: Route.ActionArgs) {
  const userId = context.get(userIdContext) as string;
  invariantResponse(Boolean(userId), "Unauthorized", { status: 401 });

  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  const intent = formData.get("intent");

  if (intent === "delete") {
    const passkeyId = formData.get("passkeyId");
    if (typeof passkeyId !== "string") {
      return Response.json(
        { status: "error", error: "Invalid passkey ID" },
        { status: 400 }
      );
    }

    await prisma.passkey.delete({
      where: {
        id: passkeyId,
        userId, // Ensure the passkey belongs to the user
      },
    });
    return Response.json({ status: "success" });
  }

  return Response.json(
    { status: "error", error: "Invalid intent" },
    { status: 400 }
  );
}

const RegistrationOptionsSchema = z.object({
  options: z.object({
    rp: z.object({
      id: z.string(),
      name: z.string(),
    }),
    user: z.object({
      id: z.string(),
      name: z.string(),
      displayName: z.string(),
    }),
    challenge: z.string(),
    pubKeyCredParams: z.array(
      z.object({
        type: z.literal("public-key"),
        alg: z.number(),
      })
    ),
    authenticatorSelection: z
      .object({
        authenticatorAttachment: z
          .enum(["platform", "cross-platform"])
          .optional(),
        residentKey: z
          .enum(["required", "preferred", "discouraged"])
          .optional(),
        userVerification: z
          .enum(["required", "preferred", "discouraged"])
          .optional(),
        requireResidentKey: z.boolean().optional(),
      })
      .optional(),
  }),
}) satisfies z.ZodType<{ options: PublicKeyCredentialCreationOptionsJSON }>;

export default function Passkeys({ loaderData }: Route.ComponentProps) {
  const revalidator = useRevalidator();
  const [error, setError] = useState<string | null>(null);

  async function handlePasskeyRegistration() {
    try {
      setError(null);
      const resp = await fetch("/webauthn/registration");
      const jsonResult = await resp.json();
      const parsedResult = RegistrationOptionsSchema.parse(jsonResult);

      const regResult = await startRegistration({
        optionsJSON: parsedResult.options,
      });

      const verificationResp = await fetch("/webauthn/registration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(regResult),
      });

      if (!verificationResp.ok) {
        throw new Error("Failed to verify registration");
      }

      revalidator.revalidate();
    } catch (err) {
      console.error("Failed to create passkey:", err);
      setError("Failed to create passkey. Please try again.");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-between gap-4">
        <h1 className="text-h1">Passkeys</h1>
        <form action={handlePasskeyRegistration}>
          <Button
            className="flex items-center gap-2"
            type="submit"
            variant="secondary"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Register new passkey</span>
          </Button>
        </form>
      </div>

      {error ? (
        <div className="rounded-lg bg-destructive/15 p-4 text-destructive">
          {error}
        </div>
      ) : null}

      {loaderData.passkeys.length ? (
        <ul className="flex flex-col gap-4" title="passkeys">
          {loaderData.passkeys.map((passkey) => (
            <li
              className="flex items-center justify-between gap-4 rounded-lg border border-muted-foreground p-4"
              key={passkey.id}
            >
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <LockClosedIcon className="h-4 w-4" />
                  <span className="font-semibold">
                    {passkey.deviceType === "platform"
                      ? "Device"
                      : "Security Key"}
                  </span>
                </div>
                <div className="text-muted-foreground text-sm">
                  Registered {formatDistanceToNow(new Date(passkey.createdAt))}{" "}
                  ago
                </div>
              </div>
              <Form method="POST">
                <AuthenticityTokenInput />
                <input name="passkeyId" type="hidden" value={passkey.id} />
                <Button
                  className="flex items-center gap-2"
                  name="intent"
                  size="sm"
                  type="submit"
                  value="delete"
                  variant="destructive"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete</span>
                </Button>
              </Form>
            </li>
          ))}
        </ul>
      ) : (
        <div className="text-center text-muted-foreground">
          No passkeys registered yet
        </div>
      )}
    </div>
  );
}
