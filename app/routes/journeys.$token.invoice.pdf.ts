import { loadClinicBrand } from "~/lib/clinic-brand.server";
import {
  findJourneyByToken,
  summarizeJourneyBill,
} from "~/lib/clinic-journey.server";
import {
  buildJourneyInvoicePdf,
  journeyFileResponse,
} from "~/lib/clinic-journey-pdf.server";
import type { Route } from "./+types/journeys.$token.invoice.pdf";

export async function loader({ params }: Route.LoaderArgs) {
  const journey = await findJourneyByToken(params.token);
  if (!journey) {
    throw new Response("Journey not found", { status: 404 });
  }
  const bytes = await buildJourneyInvoicePdf({
    bill: summarizeJourneyBill(journey),
    brand: await loadClinicBrand(journey.organisationId),
    journey,
  });
  return journeyFileResponse(
    bytes,
    `invoice-${journey.id}.pdf`,
    "application/pdf"
  );
}
