import { MapPin } from "lucide-react";
import { Link, useLoaderData } from "react-router";
import { listBookableClinics } from "~/lib/clinic.server";

export async function loader() {
  const clinics = await listBookableClinics();
  return { clinics };
}

export const meta = () => [{ title: "Book an appointment — CareFlow" }];

export default function BookIndex() {
  const { clinics } = useLoaderData<typeof loader>();

  return (
    <main className="px-5 py-10 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <p className="font-semibold text-emerald-700 text-sm">
          PATIENT BOOKING
        </p>
        <h1 className="mt-2 font-semibold text-4xl tracking-tight">
          Choose a clinic
        </h1>
        <p className="mt-2 text-muted-foreground">
          Browse available doctors, pick a time, and optionally pay in advance
          for priority status.
        </p>
        <div className="mt-8 grid gap-4">
          {clinics.length === 0 ? (
            <p className="rounded-2xl border p-6 text-muted-foreground">
              No clinics are accepting online bookings yet.
            </p>
          ) : (
            clinics.map((clinic) => (
              <article
                className="rounded-3xl border p-6"
                key={clinic.organisation.slug}
              >
                <p className="text-muted-foreground text-sm">
                  {clinic.type?.name ?? "Clinic"}
                </p>
                <h2 className="mt-1 font-semibold text-2xl">
                  <Link
                    className="hover:underline"
                    to={`/clinics/${clinic.organisation.slug}`}
                  >
                    {clinic.organisation.name}
                  </Link>
                </h2>
                {clinic.address ? (
                  <p className="mt-2 flex items-center gap-2 text-muted-foreground text-sm">
                    <MapPin className="size-4" /> {clinic.address}
                  </p>
                ) : null}
                <div className="mt-4 flex flex-wrap gap-3">
                  <Link
                    className="clinic-action rounded-full border text-sm"
                    to={`/clinics/${clinic.organisation.slug}`}
                  >
                    Clinic page
                  </Link>
                  <Link
                    className="clinic-action rounded-full bg-emerald-700 text-sm text-white"
                    to={`/book/${clinic.organisation.slug}`}
                  >
                    Book appointment
                  </Link>
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </main>
  );
}
