import { Link, useLoaderData } from "react-router";
import { requireClinicPermission } from "~/lib/clinic.server";
import { journeyAccessWhere } from "~/lib/clinic-journey.server";
import { prisma } from "~/lib/db.server";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/journeys._index";

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

export async function loader({ request }: Route.LoaderArgs) {
  const membership = await requireClinicPermission(request, "read:journey:any");
  const journeys = await prisma.patientJourney.findMany({
    where: await journeyAccessWhere(membership),
    include: {
      patient: { select: { name: true } },
      appointments: { select: { id: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return {
    journeys: journeys.map((journey) => ({
      appointmentCount: journey.appointments.length,
      id: journey.id,
      patientName: journey.patient.name,
      status: journey.status,
    })),
  };
}

export default function ClinicJourneysRoute() {
  const loaderData = useLoaderData<typeof loader>();
  return (
    <main className="mx-auto max-w-4xl px-5 py-10">
      <h1 className="font-semibold text-3xl">Patient journeys</h1>
      <ul className="mt-6 space-y-3">
        {loaderData.journeys.map((journey) => (
          <li className="rounded-2xl border p-4" key={journey.id}>
            <Link
              className="font-medium text-emerald-800"
              to={`/clinic/journeys/${journey.id}`}
            >
              {journey.patientName}
            </Link>
            <p className="text-muted-foreground text-sm">
              {journey.status} · {journey.appointmentCount} appointments
            </p>
          </li>
        ))}
      </ul>
    </main>
  );
}
