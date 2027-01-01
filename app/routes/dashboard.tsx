import {
  CalendarDays,
  CalendarOff,
  Check,
  CircleDollarSign,
  Clock3,
  Search,
  Stethoscope,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { data, Form, Link, redirect, useLoaderData } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { HoneypotInputs } from "remix-utils/honeypot/react";
import { PatientImport } from "~/components/patients/patient-import";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { formatDisplayTime, initialsForName } from "~/lib/clinic";
import {
  requireCompletedClinic,
  updateAppointmentStatus,
} from "~/lib/clinic.server";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import { checkHoneypot } from "~/lib/honeypot.server";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/dashboard";

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

export async function loader({ request }: Route.LoaderArgs) {
  const membership = await requireCompletedClinic(request);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date(startOfToday);
  endOfToday.setDate(endOfToday.getDate() + 1);
  const startOfMonth = new Date(
    startOfToday.getFullYear(),
    startOfToday.getMonth(),
    1
  );
  const weekAgo = new Date(startOfToday);
  weekAgo.setDate(weekAgo.getDate() - 6);

  const [
    appointments,
    todayAppointments,
    monthPatients,
    collectedToday,
    doctors,
    weekAppointments,
    completedCount,
    prepaidCount,
    noShowCount,
  ] = await Promise.all([
    prisma.appointment.findMany({
      where: { organisationId: membership.organisationId },
      include: { patient: true, doctor: true, payment: true },
      orderBy: [{ isPriority: "desc" }, { startsAt: "asc" }],
      take: 40,
    }),
    prisma.appointment.count({
      where: {
        organisationId: membership.organisationId,
        startsAt: { gte: startOfToday, lt: endOfToday },
      },
    }),
    prisma.patient.count({
      where: {
        organisationId: membership.organisationId,
        createdAt: { gte: startOfMonth },
      },
    }),
    prisma.appointmentPayment.aggregate({
      where: {
        status: "PAID",
        appointment: {
          organisationId: membership.organisationId,
          startsAt: { gte: startOfToday, lt: endOfToday },
        },
      },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.doctor.findMany({
      where: { organisationId: membership.organisationId },
      include: {
        availability: true,
        holidays: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.appointment.findMany({
      where: {
        organisationId: membership.organisationId,
        startsAt: { gte: weekAgo, lt: endOfToday },
      },
      select: { startsAt: true },
    }),
    prisma.appointment.count({
      where: {
        organisationId: membership.organisationId,
        status: "COMPLETED",
      },
    }),
    prisma.appointment.count({
      where: {
        organisationId: membership.organisationId,
        isPriority: true,
      },
    }),
    prisma.appointment.count({
      where: {
        organisationId: membership.organisationId,
        status: "NO_SHOW",
      },
    }),
  ]);

  const totalAppointments = await prisma.appointment.count({
    where: { organisationId: membership.organisationId },
  });

  const weekday = startOfToday.getDay();
  const doctorAvailability = doctors.map((doctor) => {
    const holiday = doctor.holidays.find(
      (item) => item.startsAt <= endOfToday && item.endsAt >= startOfToday
    );
    const hours = doctor.availability.find(
      (item) => item.weekday === weekday && item.isActive
    );
    return {
      id: doctor.id,
      name: doctor.name,
      hours: holiday
        ? holiday.reason || "On holiday"
        : hours
          ? `${hours.startsAt} – ${hours.endsAt}`
          : "Unavailable",
      active: Boolean(hours) && !holiday && doctor.active,
    };
  });

  const visitsByDay = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(weekAgo);
    day.setDate(weekAgo.getDate() + index);
    const next = new Date(day);
    next.setDate(day.getDate() + 1);
    const count = weekAppointments.filter(
      (appointment) =>
        appointment.startsAt >= day && appointment.startsAt < next
    ).length;
    return {
      day: day.toLocaleDateString([], { weekday: "short" }),
      count,
    };
  });
  const maxVisits = Math.max(...visitsByDay.map((item) => item.count), 1);

  return {
    clinicName: membership.organisation.name,
    clinicSlug: membership.organisation.slug,
    clinic: membership.clinic,
    isOwner: membership.isOwner,
    stats: {
      todayAppointments,
      monthPatients,
      collectedToday: collectedToday._sum.amount ?? 0,
      prepaidToday: collectedToday._count,
      doctorsAvailable: doctorAvailability.filter((doctor) => doctor.active)
        .length,
      doctorsTotal: doctorAvailability.length,
    },
    visitsByDay,
    maxVisits,
    attendedRate:
      totalAppointments === 0
        ? 0
        : Math.round((completedCount / totalAppointments) * 100),
    prepaidRate:
      totalAppointments === 0
        ? 0
        : Math.round((prepaidCount / totalAppointments) * 100),
    noShowCount,
    doctors: doctorAvailability,
    doctorOptions: doctors.map((doctor) => ({
      id: doctor.id,
      name: doctor.name,
    })),
    appointments: appointments.map((appointment) => ({
      id: appointment.id,
      time: formatDisplayTime(appointment.startsAt),
      patient: appointment.patient.name,
      type: appointment.reason ?? "Consultation",
      doctor: appointment.doctor.name,
      paid: appointment.isPriority,
      status: appointment.status,
      followUpAt: appointment.followUpAt?.toISOString() ?? null,
    })),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const membership = await requireCompletedClinic(request);
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  checkHoneypot(formData);
  const intent = String(formData.get("intent") || "");
  const appointmentId = String(formData.get("appointmentId") || "");

  try {
    if (intent === "start-visit") {
      await updateAppointmentStatus({
        appointmentId,
        organisationId: membership.organisationId,
        status: "IN_SESSION",
      });
    } else if (intent === "complete-one-time") {
      await updateAppointmentStatus({
        appointmentId,
        organisationId: membership.organisationId,
        status: "COMPLETED",
        oneTimeVisit: true,
        outcome: "one-time",
      });
    } else if (intent === "complete-follow-up") {
      const followUpAtValue = String(formData.get("followUpAt") || "");
      await updateAppointmentStatus({
        appointmentId,
        organisationId: membership.organisationId,
        status: "COMPLETED",
        oneTimeVisit: false,
        followUpAt: followUpAtValue ? new Date(followUpAtValue) : new Date(),
        outcome: "follow-up",
      });
    } else if (intent === "add-holiday") {
      if (!membership.isOwner) {
        return data(
          { error: "Only the clinic owner can add holidays." },
          { status: 403 }
        );
      }
      const doctorId = String(formData.get("doctorId") || "");
      const doctor = await prisma.doctor.findFirst({
        where: { id: doctorId, organisationId: membership.organisationId },
        select: { id: true },
      });
      if (!doctor) {
        return data(
          { error: "Choose a doctor from this clinic." },
          { status: 400 }
        );
      }
      await prisma.doctorHoliday.create({
        data: {
          doctorId,
          startsAt: new Date(String(formData.get("startsAt"))),
          endsAt: new Date(String(formData.get("endsAt"))),
          reason: String(formData.get("reason") || "") || null,
        },
      });
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not update the clinic.";
    return data({ error: message }, { status: 400 });
  }

  return redirect("/dashboard");
}

export const meta = () => [{ title: "Clinic dashboard — CareFlow" }];

export default function Dashboard({ actionData }: Route.ComponentProps) {
  const loaderData = useLoaderData<typeof loader>();
  const [query, setQuery] = useState("");
  const appointments = useMemo(
    () =>
      loaderData.appointments.filter((item) =>
        item.patient.toLowerCase().includes(query.toLowerCase())
      ),
    [loaderData.appointments, query]
  );

  return (
    <main className="bg-[#f7f9f6] px-5 py-8 sm:px-8 dark:bg-background">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-muted-foreground text-sm">
              {new Date().toLocaleDateString([], {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
            </p>
            <h1 className="mt-1 font-semibold text-3xl tracking-tight">
              {loaderData.clinicName}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              className="inline-flex h-10 items-center rounded-full border bg-background px-4 font-medium text-sm"
              to="/clinic/data"
            >
              Edit clinic data
            </Link>
            <Link
              className="inline-flex h-10 items-center gap-2 rounded-full bg-emerald-700 px-4 font-medium text-sm text-white"
              to={`/book/${loaderData.clinicSlug}`}
            >
              <CalendarDays className="size-4" /> New appointment
            </Link>
          </div>
        </div>

        {actionData && "error" in actionData && actionData.error ? (
          <p className="mt-4 text-destructive text-sm" role="alert">
            {actionData.error}
          </p>
        ) : null}

        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: "Appointments today",
              value: String(loaderData.stats.todayAppointments),
              detail: "Scheduled for today",
              icon: CalendarDays,
            },
            {
              label: "Patients this month",
              value: String(loaderData.stats.monthPatients),
              detail: "New records this month",
              icon: Users,
            },
            {
              label: "Collected today",
              value: `$${loaderData.stats.collectedToday}`,
              detail: `${loaderData.stats.prepaidToday} prepaid visits`,
              icon: CircleDollarSign,
            },
            {
              label: "Doctors available",
              value: `${loaderData.stats.doctorsAvailable} / ${loaderData.stats.doctorsTotal}`,
              detail: "Based on hours and holidays",
              icon: Stethoscope,
            },
          ].map(({ label, value, detail, icon: Icon }) => (
            <article
              className="rounded-2xl border bg-background p-5"
              key={label}
            >
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground text-sm">{label}</span>
                <Icon className="size-5 text-emerald-700" />
              </div>
              <p className="mt-3 font-semibold text-3xl">{value}</p>
              <p className="mt-1 text-muted-foreground text-xs">{detail}</p>
            </article>
          ))}
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          <section className="rounded-2xl border bg-background p-5 sm:p-6">
            <h2 className="font-semibold text-lg">Patient visits</h2>
            <p className="text-muted-foreground text-sm">Last 7 days</p>
            <div className="mt-8 flex h-48 items-end gap-3 border-b px-2 sm:gap-5">
              {loaderData.visitsByDay.map((item) => (
                <div
                  className="flex h-full flex-1 flex-col justify-end gap-2"
                  key={item.day}
                >
                  <div
                    className="w-full rounded-t-lg bg-emerald-200 dark:bg-emerald-900"
                    style={{
                      height: `${Math.max((item.count / loaderData.maxVisits) * 100, 8)}%`,
                    }}
                  />
                  <span className="pb-2 text-center text-muted-foreground text-xs">
                    {item.day}
                  </span>
                </div>
              ))}
            </div>
          </section>
          <section className="rounded-2xl border bg-background p-5 sm:p-6">
            <h2 className="font-semibold text-lg">Clinic snapshot</h2>
            <p className="text-muted-foreground text-sm">Current performance</p>
            <div className="mt-7 space-y-4 text-sm">
              <div>
                <p className="text-muted-foreground">Attended</p>
                <p className="font-semibold text-2xl">
                  {loaderData.attendedRate}%
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Prepaid</p>
                <p className="font-semibold">
                  {loaderData.prepaidRate}% of visits
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">No-shows</p>
                <p className="font-semibold">{loaderData.noShowCount}</p>
              </div>
            </div>
          </section>
        </div>

        <div className="mt-6">
          <PatientImport />
        </div>

        {loaderData.isOwner ? (
          <section className="mt-6 rounded-2xl border bg-background p-5">
            <div className="mb-4 flex items-center gap-2">
              <CalendarOff className="size-4" />
              <h2 className="font-semibold">Add holiday</h2>
            </div>
            <Form className="grid gap-3 sm:grid-cols-5" method="post">
              <AuthenticityTokenInput />
              <HoneypotInputs />
              <input name="intent" type="hidden" value="add-holiday" />
              <div className="grid gap-2">
                <Label htmlFor="holiday-doctor">Doctor</Label>
                <select
                  className="h-10 rounded-md border bg-background px-3 text-sm"
                  id="holiday-doctor"
                  name="doctorId"
                  required
                >
                  {loaderData.doctorOptions.map((doctor) => (
                    <option key={doctor.id} value={doctor.id}>
                      {doctor.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="holiday-start">Starts</Label>
                <Input
                  id="holiday-start"
                  name="startsAt"
                  required
                  type="date"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="holiday-end">Ends</Label>
                <Input id="holiday-end" name="endsAt" required type="date" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="holiday-reason">Reason</Label>
                <Input id="holiday-reason" name="reason" />
              </div>
              <div className="self-end">
                <Button type="submit">Save holiday</Button>
              </div>
            </Form>
          </section>
        ) : null}

        <section className="mt-6 overflow-hidden rounded-2xl border bg-background">
          <div className="flex flex-col justify-between gap-3 border-b p-5 sm:flex-row sm:items-center sm:p-6">
            <div>
              <h2 className="font-semibold text-lg">Today’s schedule</h2>
              <p className="text-muted-foreground text-sm">
                Paid appointments appear first within each time slot.
              </p>
            </div>
            <label className="flex h-10 items-center gap-2 rounded-xl border px-3">
              <Search className="size-4 text-muted-foreground" />
              <input
                aria-label="Search patients"
                className="w-40 bg-transparent text-sm outline-none"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search patients"
                value={query}
              />
            </label>
          </div>
          <div className="divide-y">
            {appointments.map((item) => (
              <div
                className="grid items-center gap-3 p-4 sm:grid-cols-[70px_1.2fr_1fr_auto] sm:px-6"
                key={item.id}
              >
                <div>
                  <p className="font-semibold">{item.time}</p>
                  <p className="text-muted-foreground text-xs">45 min</p>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-medium text-sm">{item.patient}</p>
                    {item.paid ? (
                      <Badge className="bg-emerald-100 text-emerald-800">
                        PAID · PRIORITY
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-muted-foreground text-xs">{item.type}</p>
                </div>
                <div>
                  <p className="text-sm">{item.doctor}</p>
                  <p className="text-muted-foreground text-xs">{item.status}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {item.status === "CONFIRMED" || item.status === "WAITING" ? (
                    <Form method="post">
                      <AuthenticityTokenInput />
                      <HoneypotInputs />
                      <input name="intent" type="hidden" value="start-visit" />
                      <input
                        name="appointmentId"
                        type="hidden"
                        value={item.id}
                      />
                      <Button size="sm" type="submit" variant="outline">
                        Start visit
                      </Button>
                    </Form>
                  ) : null}
                  {item.status === "IN_SESSION" ? (
                    <>
                      <Form method="post">
                        <AuthenticityTokenInput />
                        <HoneypotInputs />
                        <input
                          name="intent"
                          type="hidden"
                          value="complete-one-time"
                        />
                        <input
                          name="appointmentId"
                          type="hidden"
                          value={item.id}
                        />
                        <Button size="sm" type="submit" variant="outline">
                          One-time
                        </Button>
                      </Form>
                      <Form className="flex gap-2" method="post">
                        <AuthenticityTokenInput />
                        <HoneypotInputs />
                        <input
                          name="intent"
                          type="hidden"
                          value="complete-follow-up"
                        />
                        <input
                          name="appointmentId"
                          type="hidden"
                          value={item.id}
                        />
                        <Input
                          aria-label={`Follow-up date for ${item.patient}`}
                          name="followUpAt"
                          type="date"
                        />
                        <Button size="sm" type="submit">
                          Complete & follow up
                        </Button>
                      </Form>
                    </>
                  ) : null}
                  {item.status === "COMPLETED" ? (
                    <span className="flex items-center gap-1 text-emerald-700 text-sm">
                      <Check className="size-4" /> Done
                      {item.followUpAt ? " · Follow-up set" : ""}
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <section className="rounded-2xl border bg-background p-6">
            <div className="flex justify-between">
              <div>
                <h2 className="font-semibold">Doctor availability</h2>
                <p className="text-muted-foreground text-sm">
                  Today’s clinical team
                </p>
              </div>
              <Clock3 className="size-5 text-emerald-700" />
            </div>
            <div className="mt-5 space-y-4">
              {loaderData.doctors.map((doctor) => (
                <div className="flex items-center gap-3" key={doctor.id}>
                  <div className="flex size-9 items-center justify-center rounded-full bg-emerald-100 font-semibold text-emerald-800 text-xs">
                    {initialsForName(doctor.name)}
                  </div>
                  <div className="flex-1">
                    <p className="font-medium text-sm">{doctor.name}</p>
                    <p className="text-muted-foreground text-xs">
                      {doctor.hours}
                    </p>
                  </div>
                  <span
                    className={`size-2 rounded-full ${doctor.active ? "bg-emerald-500" : "bg-amber-500"}`}
                  />
                </div>
              ))}
            </div>
          </section>
          <section className="rounded-2xl bg-emerald-950 p-6 text-white">
            <p className="text-emerald-300 text-sm">PRIORITY QUEUE</p>
            <h2 className="mt-3 font-semibold text-2xl">
              Prepaid visits stay first.
            </h2>
            <p className="mt-2 text-emerald-100/70 text-sm leading-6">
              Patients who pay in advance receive priority status on the daily
              schedule.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
