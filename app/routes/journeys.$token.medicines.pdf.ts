import { loadClinicBrand } from "~/lib/clinic-brand.server";
import { findJourneyByToken } from "~/lib/clinic-journey.server";
import {
  buildMedicineInvoicePdf,
  journeyFileResponse,
} from "~/lib/clinic-journey-pdf.server";
import type { Route } from "./+types/journeys.$token.medicines.pdf";

export async function loader({ params }: Route.LoaderArgs) {
  const journey = await findJourneyByToken(params.token);
  if (!journey) {
    throw new Response("Journey not found", { status: 404 });
  }
  const bytes = await buildMedicineInvoicePdf({
    brand: await loadClinicBrand(journey.organisationId),
    journey,
  });
  return journeyFileResponse(
    bytes,
    `medicines-${journey.id}.pdf`,
    "application/pdf"
  );
}
