import { useState } from "react";
import { Form, Link, redirect, useLoaderData } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { HoneypotInputs } from "remix-utils/honeypot/react";
import { WaiverSignEmail } from "~/components/mails/waiver-sign-email";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import {
  clinicHasPermission,
  requireClinicPermission,
} from "~/lib/clinic.server";
import { loadClinicBrand } from "~/lib/clinic-brand.server";
import {
  ensureWaiverTemplate,
  sendWaiverRequest,
  updateWaiverTemplate,
} from "~/lib/clinic-waiver.server";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import { sendEmail } from "~/lib/email.server";
import { checkHoneypot } from "~/lib/honeypot.server";
import { getDomainUrl } from "~/lib/utils";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/waivers";

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

export async function loader({ request }: Route.LoaderArgs) {
  const membership = await requireClinicPermission(request, "read:waiver:any");
  const url = new URL(request.url);
  const appointmentId = url.searchParams.get("appointmentId") ?? "";
  const [template, brand, patients, waivers, appointment] = await Promise.all([
    ensureWaiverTemplate(membership.organisationId),
    loadClinicBrand(membership.organisationId),
    prisma.patient.findMany({
      where: { organisationId: membership.organisationId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true },
    }),
    prisma.waiverRequest.findMany({
      where: { organisationId: membership.organisationId },
      include: { patient: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    appointmentId
      ? prisma.appointment.findFirst({
          where: {
            id: appointmentId,
            organisationId: membership.organisationId,
          },
          select: {
            id: true,
            patientId: true,
            patient: { select: { name: true } },
          },
        })
      : Promise.resolve(null),
  ]);

  return {
    brand: {
      address: brand.address,
      email: brand.email,
      hasLogo: Boolean(brand.logoBytes),
      name: brand.name,
      phone: brand.phone,
      slug: brand.slug,
      website: brand.website,
    },
    template,
    patients,
    appointment,
    canEditTemplate: clinicHasPermission(membership, "update:waiver:any"),
    canSend: clinicHasPermission(membership, "create:waiver:any"),
    waivers: waivers.map((waiver) => ({
      id: waiver.id,
      title: waiver.title,
      status: waiver.status,
      patientName: waiver.patient.name,
      signedAt: waiver.signedAt?.toISOString() ?? null,
    })),
  };
}

async function saveTemplateAction(request: Request, formData: FormData) {
  const membership = await requireClinicPermission(
    request,
    "update:waiver:any"
  );
  try {
    await updateWaiverTemplate({
      organisationId: membership.organisationId,
      title: String(formData.get("title") || ""),
      body: String(formData.get("body") || ""),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not save the template.";
    return { error: message };
  }
  return redirect("/clinic/waivers");
}

async function sendWaiverAction(request: Request, formData: FormData) {
  const membership = await requireClinicPermission(
    request,
    "create:waiver:any"
  );
  try {
    const { rawToken, waiver } = await sendWaiverRequest({
      organisationId: membership.organisationId,
      sentById: membership.userId,
      patientId: String(formData.get("patientId") || ""),
      appointmentId: String(formData.get("appointmentId") || "") || undefined,
      title: String(formData.get("title") || ""),
      body: String(formData.get("body") || ""),
    });
    const signUrl = `${getDomainUrl(request)}/waivers/${rawToken}`;
    if (waiver.patient.email) {
      await sendEmail({
        to: waiver.patient.email,
        subject: `${membership.organisation.name} waiver to sign`,
        react: (
          <WaiverSignEmail
            clinicName={membership.organisation.name}
            patientName={waiver.patient.name}
            signUrl={signUrl}
            title={waiver.title}
          />
        ),
      });
    }
    return { signUrl, waiverId: waiver.id };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not send the waiver.";
    return { error: message };
  }
}

export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  checkHoneypot(formData);
  const intent = String(formData.get("intent") || "");

  if (intent === "update-template") {
    return saveTemplateAction(request, formData);
  }
  if (intent === "send-waiver") {
    return sendWaiverAction(request, formData);
  }
  return { error: "Unknown waiver action." };
}

export const meta = () => [{ title: "Clinic waivers — CareFlow" }];

export default function ClinicWaiversRoute({
  actionData,
}: Route.ComponentProps) {
  const loaderData = useLoaderData<typeof loader>();
  const selectedPatientId =
    loaderData.appointment?.patientId ?? loaderData.patients[0]?.id ?? "";
  const [previewTitle, setPreviewTitle] = useState(loaderData.template.title);
  const [previewBody, setPreviewBody] = useState(loaderData.template.body);

  return (
    <main className="container mx-auto grid gap-8 py-10">
      <div>
        <p className="text-muted-foreground text-sm">CareFlow</p>
        <h1 className="font-bold text-3xl">Waivers</h1>
        <p className="mt-2 text-muted-foreground">
          Edit the clinic template, send it to a patient, and download the
          signed PDF.
        </p>
      </div>

      {actionData && "error" in actionData && actionData.error ? (
        <p className="text-destructive text-sm" role="alert">
          {actionData.error}
        </p>
      ) : null}
      {actionData && "signUrl" in actionData && actionData.signUrl ? (
        <p className="text-emerald-700 text-sm" role="status">
          Waiver sent. Patient signing link:{" "}
          <a className="underline" href={actionData.signUrl}>
            {actionData.signUrl}
          </a>
        </p>
      ) : null}

      <section className="grid gap-4 rounded-xl border bg-card p-5">
        <h2 className="font-semibold text-xl">Waiver template</h2>
        {loaderData.canEditTemplate ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <Form className="grid gap-3" method="post">
              <AuthenticityTokenInput />
              <HoneypotInputs />
              <input name="intent" type="hidden" value="update-template" />
              <div className="grid gap-2">
                <Label htmlFor="template-title">Title</Label>
                <Input
                  id="template-title"
                  name="title"
                  onChange={(event) => setPreviewTitle(event.target.value)}
                  required
                  value={previewTitle}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="template-body">Template text</Label>
                <Textarea
                  id="template-body"
                  name="body"
                  onChange={(event) => setPreviewBody(event.target.value)}
                  required
                  rows={8}
                  value={previewBody}
                />
              </div>
              <Button className="clinic-action" type="submit">
                Save template
              </Button>
            </Form>
            <article className="rounded-2xl border bg-background p-5">
              <div className="flex items-start gap-3 border-b pb-4">
                {loaderData.brand.hasLogo ? (
                  <img
                    alt=""
                    className="size-14 rounded-xl object-cover"
                    height={56}
                    src={`/clinics/${loaderData.brand.slug}/clinic-logo`}
                    width={56}
                  />
                ) : null}
                <div>
                  <p className="font-semibold">{loaderData.brand.name}</p>
                  <p className="text-muted-foreground text-xs">
                    {loaderData.brand.address}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {loaderData.brand.phone} {loaderData.brand.email}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {loaderData.brand.website}
                  </p>
                </div>
              </div>
              <h3 className="mt-4 font-semibold text-xl">{previewTitle}</h3>
              <p className="mt-2 text-muted-foreground text-sm">
                Patient: sample patient
              </p>
              <p className="mt-4 whitespace-pre-wrap text-sm leading-6">
                {previewBody}
              </p>
              <div className="mt-6 border-t pt-3 text-muted-foreground text-xs">
                <p>{loaderData.brand.name}</p>
                <p>{loaderData.brand.address}</p>
                <p>
                  {loaderData.brand.phone} {loaderData.brand.website}
                </p>
              </div>
            </article>
          </div>
        ) : (
          <div className="grid gap-2">
            <p className="font-medium">{loaderData.template.title}</p>
            <p className="text-muted-foreground text-sm">
              {loaderData.template.body}
            </p>
          </div>
        )}
      </section>

      {loaderData.canSend ? (
        <section className="grid gap-4 rounded-xl border bg-card p-5">
          <h2 className="font-semibold text-xl">Send waiver</h2>
          <Form className="grid gap-3" method="post">
            <AuthenticityTokenInput />
            <HoneypotInputs />
            <input name="intent" type="hidden" value="send-waiver" />
            {loaderData.appointment ? (
              <input
                name="appointmentId"
                type="hidden"
                value={loaderData.appointment.id}
              />
            ) : null}
            <div className="grid gap-2">
              <Label htmlFor="waiver-patient">Patient</Label>
              <select
                className="h-10 rounded-md border bg-background px-3 text-sm"
                defaultValue={selectedPatientId}
                id="waiver-patient"
                name="patientId"
                required
              >
                {loaderData.patients.map((patient) => (
                  <option key={patient.id} value={patient.id}>
                    {patient.name}
                    {patient.email ? ` · ${patient.email}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="send-title">Title</Label>
              <Input
                defaultValue={loaderData.template.title}
                id="send-title"
                name="title"
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="send-body">Waiver text</Label>
              <Textarea
                defaultValue={loaderData.template.body}
                id="send-body"
                name="body"
                required
                rows={6}
              />
            </div>
            <Button className="clinic-action" type="submit">
              Send to patient
            </Button>
          </Form>
        </section>
      ) : null}

      <section className="grid gap-3 rounded-xl border bg-card p-5">
        <h2 className="font-semibold text-xl">Recent waivers</h2>
        {loaderData.waivers.length === 0 ? (
          <p className="text-muted-foreground text-sm">No waivers sent yet.</p>
        ) : (
          loaderData.waivers.map((waiver) => (
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm"
              key={waiver.id}
            >
              <div>
                <p className="font-medium">
                  {waiver.patientName} · {waiver.title}
                </p>
                <p className="text-muted-foreground">
                  {waiver.status}
                  {waiver.signedAt
                    ? ` · signed ${waiver.signedAt.slice(0, 10)}`
                    : ""}
                </p>
              </div>
              {waiver.status === "SIGNED" ? (
                <Link
                  className="font-medium text-emerald-700 underline"
                  to={`/clinic/waivers/${waiver.id}/pdf`}
                >
                  Download PDF
                </Link>
              ) : null}
            </div>
          ))
        )}
      </section>
    </main>
  );
}
