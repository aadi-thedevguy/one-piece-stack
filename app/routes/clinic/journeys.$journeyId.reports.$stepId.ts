import { requireClinicPermission } from "~/lib/clinic.server";
import { journeyAccessWhere } from "~/lib/clinic-journey.server";
import { journeyFileResponse } from "~/lib/clinic-journey-pdf.server";
import { prisma } from "~/lib/db.server";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/journeys.$journeyId.reports.$stepId";

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

export async function loader({ params, request }: Route.LoaderArgs) {
  const membership = await requireClinicPermission(request, "read:journey:any");
  const step = await prisma.journeyStep.findFirst({
    where: {
      id: params.stepId,
      journeyId: params.journeyId,
      kind: "REPORT",
      journey: await journeyAccessWhere(membership),
    },
  });
  if (!(step?.reportBytes && step.reportMime && step.reportFilename)) {
    throw new Response("Report not found", { status: 404 });
  }
  return journeyFileResponse(
    step.reportBytes,
    step.reportFilename,
    step.reportMime
  );
}
