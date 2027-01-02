import { Link, useLoaderData } from "react-router";
import { JourneyFileView } from "~/components/clinic/journey-file";
import { findJourneyByToken } from "~/lib/clinic-journey.server";
import { serializeJourney } from "~/lib/clinic-journey-view.server";
import type { Route } from "./+types/journeys.$token._index";

export async function loader({ params }: Route.LoaderArgs) {
  const journey = await findJourneyByToken(params.token);
  if (!journey) {
    throw new Response("Journey not found", { status: 404 });
  }
  return {
    journey: serializeJourney(journey),
    token: params.token,
  };
}

export default function PatientJourneyRoute() {
  const loaderData = useLoaderData<typeof loader>();
  return (
    <main className="mx-auto max-w-4xl space-y-6 px-5 py-10">
      <JourneyFileView
        appointments={loaderData.journey.appointments}
        invoiceHref={
          loaderData.journey.status === "FINISHED"
            ? `/journeys/${loaderData.token}/invoice/pdf`
            : null
        }
        medicineHref={
          loaderData.journey.steps.some((step) => step.kind === "MEDICINE")
            ? `/journeys/${loaderData.token}/medicines/pdf`
            : null
        }
        patientName={loaderData.journey.patientName}
        reportHref={(stepId) =>
          `/journeys/${loaderData.token}/reports/${stepId}`
        }
        status={loaderData.journey.status}
        steps={loaderData.journey.steps}
      />
      {loaderData.journey.status === "FINISHED" ? (
        <Link
          className="clinic-action rounded-full border font-semibold"
          to={`/journeys/${loaderData.token}/pay`}
        >
          Pay remaining balance
        </Link>
      ) : null}
    </main>
  );
}
