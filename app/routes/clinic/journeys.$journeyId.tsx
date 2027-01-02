import { parseFormData } from "@mjackson/form-data-parser";
import { data, Form, Link, useLoaderData } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { HoneypotInputs } from "remix-utils/honeypot/react";
import { JourneyFileView } from "~/components/clinic/journey-file";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import {
  clinicHasPermission,
  requireClinicPermission,
} from "~/lib/clinic.server";
import {
  finishJourneyCare,
  journeyAccessWhere,
  journeyPatientPath,
  recordJourneyStep,
} from "~/lib/clinic-journey.server";
import {
  loadStaffJourney,
  serializeJourney,
} from "~/lib/clinic-journey-view.server";
import { validateCSRF } from "~/lib/csrf.server";
import { checkHoneypot } from "~/lib/honeypot.server";
import {
  ORG_ROLE_COMPOUNDER,
  ORG_ROLE_JUNIOR_DOCTOR,
  ORG_ROLE_OWNER,
  ORG_ROLE_SENIOR_DOCTOR,
} from "~/lib/organisation";
import { getDomainUrl } from "~/lib/utils";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/journeys.$journeyId";

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

const MAX_REPORT_SIZE = 4_000_000;

function canRecordClinical(roleName: string) {
  return (
    roleName === ORG_ROLE_OWNER ||
    roleName === ORG_ROLE_JUNIOR_DOCTOR ||
    roleName === ORG_ROLE_SENIOR_DOCTOR
  );
}

function canRecordMedicine(roleName: string) {
  return canRecordClinical(roleName) || roleName === ORG_ROLE_COMPOUNDER;
}

export async function loader({ params, request }: Route.LoaderArgs) {
  const membership = await requireClinicPermission(request, "read:journey:any");
  const journey = await loadStaffJourney({
    journeyId: params.journeyId,
    where: await journeyAccessWhere(membership),
  });
  if (!journey) {
    throw new Response("Journey not found", { status: 404 });
  }
  return {
    canUpdate: clinicHasPermission(membership, "update:journey:any"),
    clinical: canRecordClinical(membership.roleName),
    journey: serializeJourney(journey),
    medicine: canRecordMedicine(membership.roleName),
    patientPath: journeyPatientPath(journey.tokenCipher),
  };
}

async function readReport(formData: FormData) {
  const file = formData.get("report");
  if (!(file instanceof File) || file.size === 0) {
    return null;
  }
  return {
    bytes: new Uint8Array(await file.arrayBuffer()),
    filename: file.name || "report",
  };
}

export async function action({ params, request }: Route.ActionArgs) {
  const membership = await requireClinicPermission(
    request,
    "update:journey:any"
  );
  const journey = await loadStaffJourney({
    journeyId: params.journeyId,
    where: await journeyAccessWhere(membership),
  });
  if (!journey) {
    throw new Response("Journey not found", { status: 404 });
  }

  const formData = await parseFormData(request, {
    maxFileSize: MAX_REPORT_SIZE,
  });
  await validateCSRF(formData, request.headers);
  checkHoneypot(formData);
  const intent = String(formData.get("intent") || "");

  try {
    if (intent === "finish") {
      if (!canRecordClinical(membership.roleName)) {
        return data(
          { error: "Only a doctor can finish care." },
          { status: 403 }
        );
      }
      await finishJourneyCare({
        journeyId: journey.id,
        organisationId: membership.organisationId,
        origin: getDomainUrl(request),
      });
      return data({ ok: true });
    }

    if (
      (intent === "diagnosis" ||
        intent === "surgery" ||
        intent === "hospitalization") &&
      !canRecordClinical(membership.roleName)
    ) {
      return data(
        { error: "Only a doctor can record this step." },
        { status: 403 }
      );
    }
    if (intent === "medicine" && !canRecordMedicine(membership.roleName)) {
      return data({ error: "You cannot record medicines." }, { status: 403 });
    }

    await recordJourneyStep({
      formData,
      journeyId: journey.id,
      membership,
      report: intent === "report" ? await readReport(formData) : null,
    });
    return data({ ok: true });
  } catch (error) {
    return data(
      {
        error:
          error instanceof Error ? error.message : "Could not save the step.",
      },
      { status: 400 }
    );
  }
}

export default function ClinicJourneyDetailRoute({
  actionData,
}: Route.ComponentProps) {
  const loaderData = useLoaderData<typeof loader>();
  const open = loaderData.journey.status === "OPEN";
  const appointmentOptions = loaderData.journey.appointments;

  return (
    <main className="mx-auto max-w-4xl space-y-8 px-5 py-10">
      <Link className="text-emerald-800 text-sm" to="/clinic/journeys">
        All journeys
      </Link>
      <JourneyFileView
        appointments={loaderData.journey.appointments}
        invoiceHref={
          loaderData.journey.status === "FINISHED"
            ? `/clinic/journeys/${loaderData.journey.id}/invoice/pdf`
            : null
        }
        medicineHref={
          loaderData.journey.steps.some((step) => step.kind === "MEDICINE")
            ? `/clinic/journeys/${loaderData.journey.id}/medicines/pdf`
            : null
        }
        patientName={loaderData.journey.patientName}
        reportHref={(stepId) =>
          `/clinic/journeys/${loaderData.journey.id}/reports/${stepId}`
        }
        status={loaderData.journey.status}
        steps={loaderData.journey.steps}
      />
      <p className="text-sm">
        Patient file:{" "}
        <a className="text-emerald-800 underline" href={loaderData.patientPath}>
          {loaderData.patientPath}
        </a>
      </p>
      <p className="text-sm">
        Charges {loaderData.journey.bill.totalAmount}. Prepaid{" "}
        {loaderData.journey.bill.prepaidAmount}. Balance{" "}
        {loaderData.journey.bill.balanceDue}. Bill{" "}
        {loaderData.journey.billStatus}.
      </p>
      {actionData && "error" in actionData ? (
        <p className="text-red-700 text-sm">{actionData.error}</p>
      ) : null}
      {loaderData.canUpdate && open ? (
        <div className="space-y-6">
          {loaderData.clinical ? (
            <StepForm
              appointments={appointmentOptions}
              intent="diagnosis"
              title="Diagnosis"
            >
              <Label htmlFor="diagnosis">Diagnosis</Label>
              <Input id="diagnosis" name="diagnosis" required />
              <Label htmlFor="remarks">Doctor remarks</Label>
              <Textarea id="remarks" name="remarks" />
              <Label htmlFor="suggestedTest">Suggested test</Label>
              <Input
                id="suggestedTest"
                name="suggestedTest"
                placeholder="MRI, X-ray"
              />
              <Label htmlFor="diagnosisCharge">Diagnosis charge</Label>
              <Input
                defaultValue="40"
                id="diagnosisCharge"
                name="chargeAmount"
              />
              <Label htmlFor="testCharge">Test charge</Label>
              <Input defaultValue="80" id="testCharge" name="testCharge" />
            </StepForm>
          ) : null}
          <StepForm
            appointments={appointmentOptions}
            encType="multipart/form-data"
            intent="report"
            title="Attach report"
          >
            <Label htmlFor="testName">Test name</Label>
            <Input id="testName" name="testName" />
            <Label htmlFor="report">PDF or image</Label>
            <Input
              accept="application/pdf,image/png,image/jpeg"
              id="report"
              name="report"
              required
              type="file"
            />
            <Label htmlFor="reportCharge">Report charge</Label>
            <Input defaultValue="25" id="reportCharge" name="chargeAmount" />
          </StepForm>
          {loaderData.medicine ? (
            <StepForm
              appointments={appointmentOptions}
              intent="medicine"
              title="Medicine"
            >
              <Label htmlFor="medicineName">Medicine</Label>
              <Input id="medicineName" name="medicineName" required />
              <Label htmlFor="dosage">Dosage</Label>
              <Input id="dosage" name="dosage" required />
              <Label htmlFor="quantity">Quantity</Label>
              <Input defaultValue="10" id="quantity" name="quantity" required />
              <Label htmlFor="medicineCharge">Medicine charge</Label>
              <Input
                defaultValue="15"
                id="medicineCharge"
                name="chargeAmount"
              />
            </StepForm>
          ) : null}
          {loaderData.clinical ? (
            <>
              <StepForm
                appointments={appointmentOptions}
                intent="surgery"
                title="Surgery recommendation"
              >
                <Label htmlFor="surgeryRecommendation">Recommendation</Label>
                <Textarea
                  id="surgeryRecommendation"
                  name="surgeryRecommendation"
                  required
                />
                <Label htmlFor="surgeryCharge">Charge</Label>
                <Input
                  defaultValue="0"
                  id="surgeryCharge"
                  name="chargeAmount"
                />
              </StepForm>
              <StepForm
                appointments={appointmentOptions}
                intent="hospitalization"
                title="Hospitalization"
              >
                <Label htmlFor="hospitalization">Details</Label>
                <Textarea
                  id="hospitalization"
                  name="hospitalization"
                  required
                />
                <Label htmlFor="hospitalCharge">Charge</Label>
                <Input
                  defaultValue="0"
                  id="hospitalCharge"
                  name="chargeAmount"
                />
              </StepForm>
              <Form className="rounded-3xl border p-5" method="post">
                <AuthenticityTokenInput />
                <HoneypotInputs />
                <input name="intent" type="hidden" value="finish" />
                <Button className="clinic-action" type="submit">
                  Finish care and email invoice
                </Button>
              </Form>
            </>
          ) : null}
        </div>
      ) : null}
    </main>
  );
}

function StepForm({
  appointments,
  children,
  encType,
  intent,
  title,
}: {
  appointments: Array<{ doctorName: string; id: string; startsAt: string }>;
  children: React.ReactNode;
  encType?: "multipart/form-data";
  intent: string;
  title: string;
}) {
  return (
    <Form
      className="space-y-2 rounded-3xl border p-5"
      encType={encType}
      method="post"
    >
      <AuthenticityTokenInput />
      <HoneypotInputs />
      <h2 className="font-semibold">{title}</h2>
      <input name="intent" type="hidden" value={intent} />
      <Label htmlFor={`${intent}-appointment`}>Appointment</Label>
      <select
        className="h-10 w-full rounded-md border px-3 text-sm"
        id={`${intent}-appointment`}
        name="appointmentId"
        required
      >
        {appointments.map((appointment) => (
          <option key={appointment.id} value={appointment.id}>
            {appointment.startsAt} · {appointment.doctorName}
          </option>
        ))}
      </select>
      {children}
      <Button className="clinic-action" type="submit">
        Save {title.toLowerCase()}
      </Button>
    </Form>
  );
}
