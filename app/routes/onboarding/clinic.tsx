import { getFormProps, getInputProps, useForm } from "@conform-to/react";
import { getZodConstraint, parseWithZod } from "@conform-to/zod";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Clock3,
  CreditCard,
  FileSpreadsheet,
} from "lucide-react";
import { useEffect, useState } from "react";
import { data, Form, Link, redirect, useLoaderData } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { HoneypotInputs } from "remix-utils/honeypot/react";
import { z } from "zod";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { requireUserId } from "~/lib/auth/auth.server";
import { WEEKDAY_LABELS } from "~/lib/clinic";
import {
  completeClinicOnboarding,
  ensureClinicTypes,
  getOrganisationMembershipOrRedirect,
  importPatientsForOrganisation,
  updateClinicHours,
  upsertClinicProfile,
} from "~/lib/clinic.server";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import { checkHoneypot } from "~/lib/honeypot.server";
import { useIsPending } from "~/lib/utils";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/clinic";

const ProfileSchema = z.object({
  clinicName: z.string().min(2).max(100),
  clinicType: z.string().min(2).max(60),
  clinicEmail: z.string().email(),
  clinicPhone: z.string().max(30).optional(),
  clinicAddress: z.string().max(200).optional(),
});

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

export async function loader({ request }: Route.LoaderArgs) {
  const userId = await requireUserId(request);
  const organisation = await getOrganisationMembershipOrRedirect(userId);
  if (organisation.clinic?.onboardingDone) {
    throw redirect("/dashboard");
  }
  await ensureClinicTypes();
  const [types, clinic] = await Promise.all([
    prisma.clinicType.findMany({ orderBy: { name: "asc" } }),
    organisation.clinic
      ? prisma.clinic.findUnique({
          where: { id: organisation.clinic.id },
          include: {
            businessHours: { orderBy: { weekday: "asc" } },
            type: true,
          },
        })
      : null,
  ]);
  return {
    organisation,
    types,
    clinic,
  };
}

export async function action({ request }: Route.ActionArgs) {
  const userId = await requireUserId(request);
  const organisation = await getOrganisationMembershipOrRedirect(userId);
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  checkHoneypot(formData);
  const intent = String(formData.get("intent") || "profile");

  if (intent === "profile") {
    const submission = await parseWithZod(formData, { schema: ProfileSchema });
    if (submission.status !== "success") {
      return data({ result: submission.reply() }, { status: 400 });
    }
    await upsertClinicProfile({
      organisationId: organisation.id,
      name: submission.value.clinicName,
      clinicType: submission.value.clinicType,
      email: submission.value.clinicEmail,
      phone: submission.value.clinicPhone,
      address: submission.value.clinicAddress,
    });
    return data({ step: 1 });
  }

  const clinic = await prisma.clinic.findUnique({
    where: { organisationId: organisation.id },
  });
  if (!clinic) {
    return data({ error: "Save the clinic profile first." }, { status: 400 });
  }

  if (intent === "hours") {
    const hours = WEEKDAY_LABELS.map((_, weekday) => ({
      weekday,
      opensAt: String(formData.get(`opensAt-${weekday}`) || "08:30"),
      closesAt: String(formData.get(`closesAt-${weekday}`) || "17:30"),
      isOpen: formData.get(`isOpen-${weekday}`) === "on",
    }));
    await updateClinicHours(clinic.id, hours);
    return data({ step: 2 });
  }

  if (intent === "patients") {
    const file = formData.get("file");
    if (file instanceof File && file.size > 0) {
      try {
        await importPatientsForOrganisation({
          csvText: await file.text(),
          fileName: file.name,
          organisationId: organisation.id,
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Could not import the CSV.";
        return data({ error: message }, { status: 400 });
      }
    }
    return data({ step: 3 });
  }

  if (intent === "complete") {
    await completeClinicOnboarding(clinic.id);
    return redirect("/dashboard");
  }

  return data({ error: "Unknown onboarding step." }, { status: 400 });
}

const steps = ["Clinic", "Hours", "Patients", "Plan"];

export const meta = () => [{ title: "Set up your clinic — CareFlow" }];

export default function ClinicOnboardingRoute({
  actionData,
}: Route.ComponentProps) {
  const { clinic, organisation, types } = useLoaderData<typeof loader>();
  const [step, setStep] = useState(
    actionData && "step" in actionData ? actionData.step : clinic ? 1 : 0
  );
  useEffect(() => {
    if (actionData && "step" in actionData) {
      setStep(actionData.step);
    }
  }, [actionData]);
  const isPending = useIsPending();
  const [form, fields] = useForm({
    id: "clinic-onboarding",
    constraint: getZodConstraint(ProfileSchema),
    lastResult: actionData && "result" in actionData ? actionData.result : null,
    onValidate: ({ formData }) =>
      parseWithZod(formData, { schema: ProfileSchema }),
    shouldRevalidate: "onBlur",
    defaultValue: {
      clinicName: organisation.name,
      clinicType: clinic?.type?.name ?? types[0]?.name ?? "General Clinic",
      clinicEmail: clinic?.email ?? "",
      clinicPhone: clinic?.phone ?? "",
      clinicAddress: clinic?.address ?? "",
    },
  });

  return (
    <main className="min-h-[75vh] px-5 py-8 sm:px-8">
      <div className="mx-auto max-w-4xl">
        <div className="mb-10 flex items-center justify-between">
          <div>
            <p className="font-semibold text-emerald-700 text-sm">
              SET UP YOUR CLINIC
            </p>
            <h1 className="mt-1 font-semibold text-3xl tracking-tight">
              Let’s get you ready for patients
            </h1>
          </div>
          <span className="hidden text-muted-foreground text-sm sm:block">
            About 5 minutes
          </span>
        </div>
        <div className="mb-10 grid grid-cols-4 gap-2">
          {steps.map((label, index) => (
            <div key={label}>
              <div
                className={`h-1.5 rounded-full ${index <= step ? "bg-emerald-600" : "bg-muted"}`}
              />
              <p className="mt-2 text-muted-foreground text-xs">
                {index + 1}. {label}
              </p>
            </div>
          ))}
        </div>

        {actionData && "error" in actionData && actionData.error ? (
          <p className="mb-4 text-destructive text-sm" role="alert">
            {actionData.error}
          </p>
        ) : null}

        {step === 0 ? (
          <Form method="POST" {...getFormProps(form)}>
            <AuthenticityTokenInput />
            <HoneypotInputs />
            <input name="intent" type="hidden" value="profile" />
            <section className="rounded-[2rem] border bg-card p-6 shadow-sm sm:p-10">
              <div className="grid gap-5">
                <Building2 className="text-emerald-700" />
                <h2 className="font-semibold text-2xl">
                  Tell us about your clinic
                </h2>
                <p className="text-muted-foreground">
                  This information appears on your public booking page.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="grid gap-2 sm:col-span-2">
                    <Label htmlFor={fields.clinicName.id}>Clinic name</Label>
                    <Input
                      {...getInputProps(fields.clinicName, { type: "text" })}
                      placeholder="Harbor Health Clinic"
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor={fields.clinicType.id}>Clinic type</Label>
                    <Input
                      {...getInputProps(fields.clinicType, { type: "text" })}
                      list="clinic-types"
                      placeholder="General, dental, pediatric…"
                    />
                    <datalist id="clinic-types">
                      {types.map((type) => (
                        <option key={type.id} value={type.name} />
                      ))}
                    </datalist>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor={fields.clinicEmail.id}>Public email</Label>
                    <Input
                      {...getInputProps(fields.clinicEmail, { type: "email" })}
                      placeholder="hello@clinic.com"
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor={fields.clinicPhone.id}>Phone</Label>
                    <Input
                      {...getInputProps(fields.clinicPhone, { type: "tel" })}
                    />
                  </div>
                  <div className="grid gap-2 sm:col-span-2">
                    <Label htmlFor={fields.clinicAddress.id}>Address</Label>
                    <Input
                      {...getInputProps(fields.clinicAddress, { type: "text" })}
                    />
                  </div>
                </div>
              </div>
              <div className="mt-10 flex items-center justify-between border-t pt-6">
                <Link className="text-muted-foreground text-sm" to="/">
                  Cancel
                </Link>
                <Button disabled={isPending} type="submit">
                  Continue <ArrowRight className="size-4" />
                </Button>
              </div>
            </section>
          </Form>
        ) : null}

        {step === 1 ? (
          <Form method="POST">
            <AuthenticityTokenInput />
            <HoneypotInputs />
            <input name="intent" type="hidden" value="hours" />
            <section className="rounded-[2rem] border bg-card p-6 shadow-sm sm:p-10">
              <div className="grid gap-5">
                <Clock3 className="text-emerald-700" />
                <h2 className="font-semibold text-2xl">
                  Set your regular hours
                </h2>
                <p className="text-muted-foreground">
                  Weekday hours can be customized later from clinic data.
                </p>
                <div className="grid gap-3">
                  {WEEKDAY_LABELS.map((label, weekday) => {
                    const existing = clinic?.businessHours.find(
                      (hour) => hour.weekday === weekday
                    );
                    return (
                      <div
                        className="grid items-center gap-3 sm:grid-cols-[8rem_auto_1fr_1fr]"
                        key={label}
                      >
                        <Label htmlFor={`isOpen-${weekday}`}>{label}</Label>
                        <input
                          defaultChecked={existing?.isOpen ?? weekday !== 0}
                          id={`isOpen-${weekday}`}
                          name={`isOpen-${weekday}`}
                          type="checkbox"
                        />
                        <Input
                          defaultValue={existing?.opensAt ?? "08:30"}
                          name={`opensAt-${weekday}`}
                          type="time"
                        />
                        <Input
                          defaultValue={existing?.closesAt ?? "17:30"}
                          name={`closesAt-${weekday}`}
                          type="time"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="mt-10 flex items-center justify-between border-t pt-6">
                <Button
                  onClick={() => setStep(0)}
                  type="button"
                  variant="ghost"
                >
                  <ArrowLeft className="size-4" /> Back
                </Button>
                <Button disabled={isPending} type="submit">
                  Continue <ArrowRight className="size-4" />
                </Button>
              </div>
            </section>
          </Form>
        ) : null}

        {step === 2 ? (
          <Form encType="multipart/form-data" method="POST">
            <AuthenticityTokenInput />
            <HoneypotInputs />
            <input name="intent" type="hidden" value="patients" />
            <section className="rounded-[2rem] border bg-card p-6 shadow-sm sm:p-10">
              <div className="grid gap-5">
                <FileSpreadsheet className="text-emerald-700" />
                <h2 className="font-semibold text-2xl">
                  Bring your patients with you
                </h2>
                <p className="text-muted-foreground">
                  Import a CSV now, or continue and add patients from the
                  dashboard. Template doctors and starter patients are already
                  available to edit.
                </p>
                <div className="grid gap-2">
                  <Label htmlFor="onboarding-csv">Patient CSV</Label>
                  <Input
                    accept=".csv,text/csv"
                    id="onboarding-csv"
                    name="file"
                    type="file"
                  />
                </div>
              </div>
              <div className="mt-10 flex items-center justify-between border-t pt-6">
                <Button
                  onClick={() => setStep(1)}
                  type="button"
                  variant="ghost"
                >
                  <ArrowLeft className="size-4" /> Back
                </Button>
                <Button disabled={isPending} type="submit">
                  Continue <ArrowRight className="size-4" />
                </Button>
              </div>
            </section>
          </Form>
        ) : null}

        {step === 3 ? (
          <Form method="POST">
            <AuthenticityTokenInput />
            <HoneypotInputs />
            <input name="intent" type="hidden" value="complete" />
            <section className="rounded-[2rem] border bg-card p-6 shadow-sm sm:p-10">
              <div className="grid gap-5">
                <CreditCard className="text-emerald-700" />
                <h2 className="font-semibold text-2xl">
                  Start your free trial
                </h2>
                <p className="text-muted-foreground">
                  Your organisation trial is already active. Billing uses the
                  existing plans page, and you can manage the subscription from
                  clinic settings.
                </p>
                <div className="rounded-2xl bg-emerald-950 p-6 text-white">
                  <p className="text-emerald-200 text-sm">CareFlow starter</p>
                  <p className="mt-2 font-semibold text-3xl">15 days free</p>
                  <p className="mt-2 text-emerald-100">
                    Your clinic will open with editable template data.
                  </p>
                </div>
                <Link
                  className="font-medium text-emerald-700 text-sm"
                  to="/plans"
                >
                  Review plans
                </Link>
              </div>
              <div className="mt-10 flex items-center justify-between border-t pt-6">
                <Button
                  onClick={() => setStep(2)}
                  type="button"
                  variant="ghost"
                >
                  <ArrowLeft className="size-4" /> Back
                </Button>
                <Button disabled={isPending} type="submit">
                  {isPending ? "Opening dashboard…" : "Open dashboard"}
                  <Check className="size-4" />
                </Button>
              </div>
            </section>
          </Form>
        ) : null}
      </div>
    </main>
  );
}
