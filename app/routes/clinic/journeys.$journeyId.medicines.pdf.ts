import { requireClinicPermission } from "~/lib/clinic.server";
import { loadClinicBrand } from "~/lib/clinic-brand.server";
import { journeyAccessWhere } from "~/lib/clinic-journey.server";
import {
  buildMedicineInvoicePdf,
  journeyFileResponse,
} from "~/lib/clinic-journey-pdf.server";
import { loadStaffJourney } from "~/lib/clinic-journey-view.server";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/journeys.$journeyId.medicines.pdf";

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
  const bytes = await buildMedicineInvoicePdf({
    brand: await loadClinicBrand(membership.organisationId),
    journey,
  });
  return journeyFileResponse(
    bytes,
    `medicines-${journey.id}.pdf`,
    "application/pdf"
  );
}
