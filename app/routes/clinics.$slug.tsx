import { MapPin, Phone } from "lucide-react";
import { Link, useLoaderData } from "react-router";
import { getPublicClinicBySlug } from "~/lib/clinic.server";
import type { Route } from "./+types/clinics.$slug";

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

const clinicColor = (value: string, fallback: string) =>
  HEX_COLOR.test(value) ? value : fallback;

export async function loader({ params }: Route.LoaderArgs) {
  const clinic = await getPublicClinicBySlug(params.slug);
  if (!clinic) {
    throw new Response("Clinic not found", { status: 404 });
  }
  return {
    address: clinic.address,
    email: clinic.email,
    headline:
      clinic.landingHeadline ?? `${clinic.organisation.name} patient care`,
    hasHero: Boolean(clinic.heroContentType),
    hasLogo: Boolean(clinic.logoContentType),
    name: clinic.organisation.name,
    phone: clinic.phone,
    slug: clinic.organisation.slug,
    summary:
      clinic.landingSummary ??
      `${clinic.organisation.name} publishes clinic details and appointment booking for patients.`,
    themeAccent: clinicColor(clinic.themeAccent, "#f4efe6"),
    themePrimary: clinicColor(clinic.themePrimary, "#0f6b5c"),
    typeName: clinic.type?.name ?? "Clinic",
    website: clinic.website,
  };
}

export const meta: Route.MetaFunction = ({ data }) => [
  { title: data ? `${data.name} | ${data.headline}` : "Clinic" },
  {
    name: "description",
    content: data?.summary ?? "Clinic details and appointment booking.",
  },
];

export default function ClinicLandingRoute() {
  const clinic = useLoaderData<typeof loader>();
  return (
    <main
      className="min-h-screen"
      style={{ backgroundColor: clinic.themeAccent, color: "#16312c" }}
    >
      <header className="clinic-rise mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-5">
        <div className="flex items-center gap-3">
          {clinic.hasLogo ? (
            <img
              alt=""
              className="size-12 rounded-2xl object-cover"
              height={48}
              src={`/clinics/${clinic.slug}/clinic-logo`}
              width={48}
            />
          ) : null}
          <div>
            <p className="font-semibold text-lg">{clinic.name}</p>
            <p className="text-sm opacity-70">{clinic.typeName}</p>
          </div>
        </div>
        <Link
          className="clinic-action rounded-full text-sm text-white"
          style={{ backgroundColor: clinic.themePrimary }}
          to={`/book/${clinic.slug}`}
        >
          Book appointment
        </Link>
      </header>

      <section className="clinic-rise mx-auto grid max-w-5xl gap-8 px-5 pb-16 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
        <div>
          <p
            className="font-semibold text-sm"
            style={{ color: clinic.themePrimary }}
          >
            {clinic.typeName}
          </p>
          <h1 className="mt-3 font-semibold text-4xl tracking-tight sm:text-5xl">
            {clinic.headline}
          </h1>
          <p className="mt-4 max-w-xl text-base leading-7 opacity-80">
            {clinic.summary}
          </p>
          <div className="mt-6 grid gap-2 text-sm">
            {clinic.address ? (
              <p className="flex items-center gap-2">
                <MapPin className="size-4" /> {clinic.address}
              </p>
            ) : null}
            {clinic.phone ? (
              <p className="flex items-center gap-2">
                <Phone className="size-4" /> {clinic.phone}
              </p>
            ) : null}
            {clinic.email ? <p>{clinic.email}</p> : null}
            {clinic.website ? (
              <a className="underline" href={clinic.website}>
                {clinic.website}
              </a>
            ) : null}
          </div>
        </div>
        {clinic.hasHero ? (
          <img
            alt={`${clinic.name} reception`}
            className="h-72 w-full rounded-[2rem] object-cover shadow-sm lg:h-[28rem]"
            height={720}
            src={`/clinics/${clinic.slug}/hero`}
            width={1280}
          />
        ) : (
          <div
            className="h-72 rounded-[2rem] lg:h-[28rem]"
            style={{ backgroundColor: clinic.themePrimary }}
          />
        )}
      </section>

      <footer className="border-black/10 border-t px-5 py-8">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 text-sm">
          <h2 className="font-semibold text-base">{clinic.name}</h2>
          {clinic.address ? <p>{clinic.address}</p> : null}
          {clinic.phone ? <p>{clinic.phone}</p> : null}
          {clinic.email ? <p>{clinic.email}</p> : null}
          {clinic.website ? (
            <a className="underline" href={clinic.website}>
              {clinic.website}
            </a>
          ) : null}
        </div>
      </footer>
    </main>
  );
}
