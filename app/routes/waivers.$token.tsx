import { data, Form, useLoaderData } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { HoneypotInputs } from "remix-utils/honeypot/react";
import { SignaturePad } from "~/components/clinic/signature-pad";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { formatDateOnly } from "~/lib/clinic";
import {
  getWaiverByToken,
  signWaiverRequest,
} from "~/lib/clinic-waiver.server";
import { validateCSRF } from "~/lib/csrf.server";
import { checkHoneypot } from "~/lib/honeypot.server";
import type { Route } from "./+types/waivers.$token";

export async function loader({ params }: Route.LoaderArgs) {
  const waiver = await getWaiverByToken(params.token);
  if (!waiver) {
    throw new Response("Waiver not found", { status: 404 });
  }
  const expired =
    waiver.status !== "SIGNED" && waiver.expiresAt.getTime() < Date.now();
  return {
    title: waiver.title,
    body: waiver.body,
    status: waiver.status,
    expired,
    clinicName: waiver.organisation.name,
    patientName: waiver.patient.name,
    needsDateOfBirth: !waiver.patient.dateOfBirth,
    patientAge: waiver.patientAge,
    signedAt: waiver.signedAt ? formatDateOnly(waiver.signedAt) : null,
    token: params.token,
  };
}

export async function action({ params, request }: Route.ActionArgs) {
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  checkHoneypot(formData);
  try {
    await signWaiverRequest({
      rawToken: params.token,
      signatureDataUrl: String(formData.get("signature") || ""),
      dateOfBirthValue: String(formData.get("dateOfBirth") || "") || undefined,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not sign the waiver.";
    return data({ error: message }, { status: 400 });
  }
  return data({ signed: true });
}

export const meta = () => [{ title: "Sign waiver — CareFlow" }];

export default function PatientWaiverRoute({
  actionData,
}: Route.ComponentProps) {
  const loaderData = useLoaderData<typeof loader>();
  const signed =
    loaderData.status === "SIGNED" ||
    Boolean(actionData && "signed" in actionData && actionData.signed);

  return (
    <main className="mx-auto grid max-w-2xl gap-6 px-5 py-10">
      <div>
        <p className="text-muted-foreground text-sm">{loaderData.clinicName}</p>
        <h1 className="font-semibold text-3xl">{loaderData.title}</h1>
        <p className="mt-2 text-muted-foreground">
          Patient: {loaderData.patientName}
        </p>
      </div>
      <p className="whitespace-pre-wrap text-sm leading-6">{loaderData.body}</p>

      {actionData && "error" in actionData && actionData.error ? (
        <p className="text-destructive text-sm" role="alert">
          {actionData.error}
        </p>
      ) : null}

      {loaderData.expired ? (
        <p className="text-destructive text-sm" role="alert">
          This waiver link has expired. Ask the clinic to send a new one.
        </p>
      ) : null}

      {signed ? (
        <section className="grid gap-3 rounded-xl border bg-card p-5">
          <p className="font-medium">Waiver signed</p>
          {loaderData.patientAge === null ? null : (
            <p className="text-sm">
              {loaderData.patientName}, age {loaderData.patientAge}
              {loaderData.signedAt ? ` · signed ${loaderData.signedAt}` : ""}
            </p>
          )}
          <a
            className="font-medium text-emerald-700 underline"
            href={`/waivers/${loaderData.token}/pdf`}
          >
            Download signed PDF
          </a>
        </section>
      ) : null}

      {signed || loaderData.expired ? null : (
        <Form
          className="grid gap-4 rounded-xl border bg-card p-5"
          method="post"
        >
          <AuthenticityTokenInput />
          <HoneypotInputs />
          {loaderData.needsDateOfBirth ? (
            <div className="grid gap-2">
              <Label htmlFor="date-of-birth">Date of birth</Label>
              <Input
                id="date-of-birth"
                name="dateOfBirth"
                required
                type="date"
              />
            </div>
          ) : null}
          <SignaturePad name="signature" />
          <Button className="clinic-action" type="submit">
            Sign waiver
          </Button>
        </Form>
      )}
    </main>
  );
}
