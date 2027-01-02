import { requireClinicPermission } from "~/lib/clinic.server";
import {
  journeyAccessWhere,
  summarizeJourneyBill,
} from "~/lib/clinic-journey.server";
import {
  buildJourneyInvoicePdf,
  journeyFileResponse,
} from "~/lib/clinic-journey-pdf.server";
import { loadStaffJourney } from "~/lib/clinic-journey-view.server";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/journeys.$journeyId.invoice.pdf";

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

export async function loader({ params, request }: Route.LoaderArgs) {
  const membership = await requireClinicPermission(request, "read:journey:any");
  const journey = await loadStaffJourney({
    journeyId: params.journeyId,
    where: await journeyAccessWhere(membership),
  });
  if (!journey) {
    throw new Response("Journey not found", { status: 404 });
  }
  const bytes =
    journey.invoicePdf ??
    (await buildJourneyInvoicePdf({
      bill: summarizeJourneyBill(journey),
      clinicName: journey.organisation.name,
      journey,
    }));
  return journeyFileResponse(
    bytes,
    `invoice-${journey.id}.pdf`,
    "application/pdf"
  );
}
