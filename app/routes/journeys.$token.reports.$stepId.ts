import { findJourneyByToken } from "~/lib/clinic-journey.server";
import { journeyFileResponse } from "~/lib/clinic-journey-pdf.server";
import type { Route } from "./+types/journeys.$token.reports.$stepId";

export async function loader({ params }: Route.LoaderArgs) {
  const journey = await findJourneyByToken(params.token);
  const step = journey?.steps.find(
    (item) => item.id === params.stepId && item.kind === "REPORT"
  );
  if (!(step?.reportBytes && step.reportMime && step.reportFilename)) {
    throw new Response("Report not found", { status: 404 });
  }
  return journeyFileResponse(
    step.reportBytes,
    step.reportFilename,
    step.reportMime
  );
}
