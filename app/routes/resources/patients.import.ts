import { data } from "react-router";
import { requireUserId } from "~/lib/auth/auth.server";
import {
  clinicHasPermission,
  getClinicMembershipForUser,
  importPatientsForOrganisation,
} from "~/lib/clinic.server";
import { MAX_PATIENT_CSV_BYTES } from "~/lib/clinic-csv";
import { validateCSRF } from "~/lib/csrf.server";
import { checkHoneypot } from "~/lib/honeypot.server";
import type { Route } from "./+types/patients.import";

export async function action({ request }: Route.ActionArgs) {
  const userId = await requireUserId(request);
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  checkHoneypot(formData);

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return data({ error: "Choose a CSV file to import." }, { status: 400 });
  }
  if (file.size > MAX_PATIENT_CSV_BYTES) {
    return data(
      { error: "The CSV must be 10 MB or smaller." },
      { status: 400 }
    );
  }

  const membership = await getClinicMembershipForUser(userId);
  if (
    !(
      membership?.clinic.onboardingDone &&
      clinicHasPermission(membership, "create:patient:any")
    )
  ) {
    return data(
      { error: "You are not allowed to import patients." },
      { status: 403 }
    );
  }

  try {
    const result = await importPatientsForOrganisation({
      csvText: await file.text(),
      fileName: file.name,
      organisationId: membership.organisationId,
    });
    return data(result);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not import the CSV.";
    return data({ error: message }, { status: 400 });
  }
}
