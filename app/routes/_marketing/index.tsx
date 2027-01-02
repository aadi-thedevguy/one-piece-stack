import {
  ArrowRight,
  CalendarCheck2,
  Check,
  Clock3,
  HeartPulse,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
} from "lucide-react";
import { Link, useLoaderData } from "react-router";
import { prisma } from "~/lib/db.server";
import type { Route } from "./+types/index";

const features = [
  {
    icon: CalendarCheck2,
    title: "Booking that fills your calendar",
    copy: "Patients choose a doctor, pick a live time slot, and receive confirmations automatically.",
  },
  {
    icon: Users,
    title: "One clear patient record",
    copy: "Import your existing CSV in minutes and keep appointments, notes, and payment status together.",
  },
  {
    icon: Clock3,
    title: "Schedules without the back-and-forth",
    copy: "Doctors control weekly availability, leave, and holidays from one simple calendar.",
  },
  {
    icon: ShieldCheck,
    title: "Prepaid patients, prioritized",
    copy: "Secure advance payment reduces no-shows and automatically moves paid visits up the queue.",
  },
];

export async function loader() {
  const doctors = await prisma.doctor.findMany({
    where: { active: true, organisation: { clinic: { onboardingDone: true } } },
    include: { organisation: { select: { name: true, slug: true } } },
    take: 6,
    orderBy: { name: "asc" },
  });
  return {
    doctors: doctors.map((doctor) => ({
      id: doctor.id,
      name: doctor.name,
      specialty: doctor.specialty,
      clinic: doctor.organisation.name,
      slug: doctor.organisation.slug,
    })),
  };
}

export const meta: Route.MetaFunction = () => [
  { title: "CareFlow — Modern appointment management for clinics" },
  {
    name: "description",
    content:
      "Run your clinic with effortless scheduling, patient management, and advance payments.",
  },
];

export default function Index() {
  const { doctors } = useLoaderData<typeof loader>();

  return (
    <main className="overflow-hidden">
      <section className="relative px-5 pt-12 pb-20 sm:px-8 lg:pt-20 lg:pb-28">
        <div className="absolute top-0 -right-40 -z-10 h-96 w-96 rounded-full bg-emerald-100/70 blur-3xl dark:bg-emerald-900/20" />
        <div className="mx-auto grid max-w-7xl items-center gap-14 lg:grid-cols-[1.05fr_.95fr]">
          <div>
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800 text-sm dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              <Sparkles className="size-4" /> Built for independent clinics
            </div>
            <h1 className="max-w-3xl font-semibold text-5xl tracking-[-0.045em] sm:text-6xl lg:text-7xl">
              More care. Less clinic admin.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted-foreground leading-8">
              CareFlow brings your appointments, patients, doctors, and payments
              into one calm workspace—so your team can focus on people, not
              paperwork.
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-emerald-700 px-6 font-semibold text-white transition hover:bg-emerald-800"
                to="/signup"
              >
                Start your clinic <ArrowRight className="size-4" />
              </Link>
              <Link
                className="inline-flex h-12 items-center justify-center rounded-full border border-border bg-background px-6 font-semibold transition hover:bg-muted"
                to="/book"
              >
                Book an appointment
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-muted-foreground text-sm">
              <span className="flex items-center gap-1.5">
                <Check className="size-4 text-emerald-600" /> 15-day trial
              </span>
              <span className="flex items-center gap-1.5">
                <Check className="size-4 text-emerald-600" /> No card required
              </span>
              <span className="flex items-center gap-1.5">
                <Check className="size-4 text-emerald-600" /> Set up in 10
                minutes
              </span>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-xl">
            <div className="rounded-[2rem] border border-emerald-900/10 bg-[#f7faf7] p-4 shadow-2xl shadow-emerald-950/10 sm:p-6 dark:bg-card">
              <div className="mb-6 flex items-center justify-between">
                <div>
                  <p className="text-muted-foreground text-sm">Good morning,</p>
                  <p className="font-semibold text-xl">Harbor Health Clinic</p>
                </div>
                <div className="flex size-11 items-center justify-center rounded-full bg-emerald-700 font-bold text-white">
                  HH
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                {[
                  ["Today", "18"],
                  ["Waiting", "04"],
                  ["Prepaid", "12"],
                ].map(([label, value]) => (
                  <div
                    className="rounded-2xl border bg-white p-4 dark:bg-background"
                    key={label}
                  >
                    <p className="text-muted-foreground text-xs">{label}</p>
                    <p className="mt-1 font-semibold text-2xl">{value}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section
        className="border-y bg-[#f6f8f5] px-5 py-20 sm:px-8 dark:bg-card/40"
        id="features"
      >
        <div className="mx-auto max-w-7xl">
          <div className="max-w-2xl">
            <p className="font-semibold text-emerald-700 text-sm uppercase tracking-widest">
              Everything connected
            </p>
            <h2 className="mt-3 font-semibold text-3xl tracking-tight sm:text-5xl">
              A healthier way to run your clinic
            </h2>
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {features.map(({ icon: Icon, title, copy }) => (
              <article
                className="rounded-3xl border bg-background p-6"
                key={title}
              >
                <div className="mb-8 flex size-11 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  <Icon className="size-5" />
                </div>
                <h3 className="font-semibold text-lg">{title}</h3>
                <p className="mt-2 text-muted-foreground text-sm leading-6">
                  {copy}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="px-5 py-20 sm:px-8 lg:py-28" id="doctors">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div>
              <p className="font-semibold text-emerald-700 text-sm uppercase tracking-widest">
                Meet your care team
              </p>
              <h2 className="mt-3 font-semibold text-3xl tracking-tight sm:text-5xl">
                The right doctor, right on time
              </h2>
            </div>
            <Link className="font-semibold text-emerald-700" to="/book">
              View all availability →
            </Link>
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {doctors.map((doctor) => (
              <Link
                className="flex items-center gap-4 rounded-3xl border p-5"
                key={doctor.id}
                to={`/clinics/${doctor.slug}`}
              >
                <div className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 font-semibold text-emerald-800 text-lg">
                  {doctor.name
                    .split(" ")
                    .slice(-2)
                    .map((part) => part[0])
                    .join("")}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold">{doctor.name}</h3>
                  <p className="text-muted-foreground text-sm">
                    {doctor.specialty}
                  </p>
                  <p className="mt-2 font-medium text-emerald-700 text-xs">
                    {doctor.clinic}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="px-5 pb-20 sm:px-8 lg:pb-28" id="pricing">
        <div className="mx-auto grid max-w-7xl overflow-hidden rounded-[2rem] bg-emerald-950 text-white lg:grid-cols-2">
          <div className="p-8 sm:p-12 lg:p-16">
            <HeartPulse className="size-9 text-emerald-300" />
            <h2 className="mt-8 font-semibold text-3xl tracking-tight sm:text-5xl">
              Simple pricing.
              <br />
              Better care.
            </h2>
            <p className="mt-5 max-w-md text-emerald-100/75 leading-7">
              Clinic subscriptions reuse the stack plans, seats, and checkout.
            </p>
            <Link
              className="mt-8 inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 font-semibold text-emerald-950"
              to="/plans"
            >
              View plans <ArrowRight className="size-4" />
            </Link>
          </div>
          <div className="bg-emerald-900/50 p-8 sm:p-12 lg:p-16">
            <p className="font-semibold text-emerald-200">
              Everything included
            </p>
            <ul className="mt-7 grid gap-5">
              {[
                "Unlimited patient records",
                "Online bookings",
                "Advance payment collection",
                "CSV patient import",
                "Analytics & daily reports",
                "Availability & holiday calendar",
              ].map((item) => (
                <li
                  className="flex items-center gap-3 text-emerald-50"
                  key={item}
                >
                  <span className="flex size-6 items-center justify-center rounded-full bg-emerald-400/20">
                    <Check className="size-4 text-emerald-300" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="border-t px-5 py-20 text-center sm:px-8">
        <div className="mx-auto max-w-2xl">
          <div className="mb-5 flex justify-center gap-1 text-amber-500">
            {[1, 2, 3, 4, 5].map((n) => (
              <Star className="size-5 fill-current" key={n} />
            ))}
          </div>
          <blockquote className="font-medium text-2xl leading-10">
            “CareFlow gives our front desk back two hours every day. Our
            patients love booking online, and prepaid visits have nearly
            eliminated no-shows.”
          </blockquote>
          <p className="mt-5 font-semibold">Dr. Amara Lewis</p>
          <p className="text-muted-foreground text-sm">
            Owner, Harbor Health Clinic
          </p>
        </div>
      </section>
    </main>
  );
}
