import {
  CalendarDays,
  Check,
  CreditCard,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { useMemo, useState } from "react";
import { data, Form, Link, redirect, useLoaderData } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { HoneypotInputs } from "remix-utils/honeypot/react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  bookingConfirmationHeaders,
  readBookingConfirmation,
} from "~/lib/booking-confirmation.server";
import { formatDisplayTime, formatFee, initialsForName } from "~/lib/clinic";
import {
  bookAppointment,
  getPublicAppointmentConfirmation,
  getPublicClinicBySlug,
  listAvailableSlots,
} from "~/lib/clinic.server";
import {
  journeyPatientPath,
  sendJourneyAccessEmail,
} from "~/lib/clinic-journey.server";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import { checkHoneypot } from "~/lib/honeypot.server";
import { createAppointmentCheckoutSession } from "~/lib/payment.server";
import type { Route } from "./+types/$slug";

function upcomingDates(days = 7) {
  return Array.from({ length: days }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() + index);
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return {
      iso: `${date.getFullYear()}-${month}-${day}`,
      weekday: date.toLocaleDateString([], { weekday: "short" }),
      day: String(date.getDate()),
    };
  });
}

export async function loader({ params, request }: Route.LoaderArgs) {
  const clinic = await getPublicClinicBySlug(params.slug);
  if (!clinic) {
    throw new Response("Clinic not found", { status: 404 });
  }
  const doctors = await prisma.doctor.findMany({
    where: { organisationId: clinic.organisation.id, active: true },
    orderBy: { name: "asc" },
  });
  const url = new URL(request.url);
  const doctorId = url.searchParams.get("doctorId") ?? doctors[0]?.id ?? "";
  const date = url.searchParams.get("date") ?? upcomingDates()[0]?.iso ?? "";
  const slots =
    doctorId && date
      ? await listAvailableSlots({
          date: new Date(`${date}T00:00:00`),
          doctorId,
          organisationId: clinic.organisation.id,
        })
      : [];

  return {
    clinic: {
      name: clinic.organisation.name,
      slug: clinic.organisation.slug,
      address: clinic.address,
    },
    doctors: doctors.map((doctor) => ({
      id: doctor.id,
      name: doctor.name,
      specialty: doctor.specialty,
      fee: doctor.consultationFee,
    })),
    selectedDoctorId: doctorId,
    selectedDate: date,
    slots: slots.map((slot) => slot.label),
    dates: upcomingDates(),
    confirmation: await loadConfirmationView({
      appointmentId:
        url.searchParams.get("confirmed") === "1"
          ? (url.searchParams.get("appointmentId") ?? "")
          : "",
      organisationId: clinic.organisation.id,
      request,
    }),
  };
}

async function loadConfirmationView({
  appointmentId,
  organisationId,
  request,
}: {
  appointmentId: string;
  organisationId: string;
  request: Request;
}) {
  if (!appointmentId) {
    return null;
  }
  const appointment = await getPublicAppointmentConfirmation({
    appointmentId,
    organisationId,
  });
  if (!appointment) {
    return null;
  }
  const booking = await readBookingConfirmation(request);
  const canShowJourney =
    booking?.appointmentId === appointment.id && booking.showJourney;
  const journey = canShowJourney
    ? await prisma.patientJourney.findFirst({
        where: { appointments: { some: { id: appointment.id } } },
        select: { tokenCipher: true },
      })
    : null;
  const month = String(appointment.startsAt.getMonth() + 1).padStart(2, "0");
  const day = String(appointment.startsAt.getDate()).padStart(2, "0");
  return {
    doctorName: appointment.doctor.name,
    date: `${appointment.startsAt.getFullYear()}-${month}-${day}`,
    time: formatDisplayTime(appointment.startsAt),
    journeyPath: journey ? journeyPatientPath(journey.tokenCipher) : null,
    prepaid: appointment.payment?.status === "PAID",
  };
}

export async function action({ params, request }: Route.ActionArgs) {
  const clinic = await getPublicClinicBySlug(params.slug);
  if (!clinic) {
    throw new Response("Clinic not found", { status: 404 });
  }
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  checkHoneypot(formData);

  try {
    const payNow = formData.get("payNow") === "1";
    const { appointment, createdPatient } = await bookAppointment({
      organisationId: clinic.organisation.id,
      doctorId: String(formData.get("doctorId") || ""),
      date: String(formData.get("date") || ""),
      time: String(formData.get("time") || ""),
      patientName: String(formData.get("patientName") || "").trim(),
      patientEmail: String(formData.get("patientEmail") || "").trim(),
      patientPhone: String(formData.get("patientPhone") || "").trim(),
      reason: String(formData.get("reason") || "").trim(),
    });
    const origin = process.env.SERVER_URL ?? new URL(request.url).origin;
    await sendJourneyAccessEmail({
      appointmentId: appointment.id,
      origin,
    });
    const confirmationUrl = `/book/${params.slug}?confirmed=1&appointmentId=${appointment.id}`;
    const confirmationHeaders = await bookingConfirmationHeaders({
      appointmentId: appointment.id,
      showJourney: createdPatient,
    });
    if (payNow && appointment.payment && process.env.DODO_PAYMENTS_API_KEY) {
      const checkoutUrl = await createAppointmentCheckoutSession({
        amountDollars: appointment.payment.amount,
        appointmentPaymentId: appointment.payment.id,
        customerEmail: appointment.patient.email ?? "",
        customerName: appointment.patient.name,
        returnUrl: `${origin}${confirmationUrl}`,
      });
      return redirect(checkoutUrl, { headers: confirmationHeaders });
    }
    return redirect(confirmationUrl, { headers: confirmationHeaders });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Could not book the appointment.";
    return data({ error: message }, { status: 400 });
  }
}

export const meta = () => [{ title: "Book an appointment — CareFlow" }];

export default function BookClinicRoute({ actionData }: Route.ComponentProps) {
  const loaderData = useLoaderData<typeof loader>();
  const [prepay, setPrepay] = useState(true);
  const selected = useMemo(
    () =>
      loaderData.doctors.find(
        (doctor) => doctor.id === loaderData.selectedDoctorId
      ) ?? loaderData.doctors[0],
    [loaderData.doctors, loaderData.selectedDoctorId]
  );

  if (loaderData.confirmation) {
    return (
      <main className="min-h-[70vh] px-5 py-20">
        <div className="mx-auto max-w-lg rounded-[2rem] border p-10 text-center shadow-sm">
          <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-100">
            <Check className="size-8 text-emerald-700" />
          </div>
          <h1 className="mt-6 font-semibold text-3xl">You’re all booked</h1>
          <p className="mt-3 text-muted-foreground">
            Your appointment with {loaderData.confirmation.doctorName} is
            confirmed for {loaderData.confirmation.date} at{" "}
            {loaderData.confirmation.time}.
          </p>
          <div className="mt-7 rounded-2xl bg-emerald-50 p-4 text-emerald-900 text-sm dark:bg-emerald-950 dark:text-emerald-100">
            {loaderData.confirmation.prepaid
              ? "Payment received — your visit has priority status."
              : "Please arrive 10 minutes early to check in. Priority is applied after payment is confirmed."}
          </div>
          {loaderData.confirmation.journeyPath ? (
            <Link
              className="clinic-action mt-7 rounded-full border font-semibold"
              to={loaderData.confirmation.journeyPath}
            >
              Open journey file
            </Link>
          ) : (
            <p className="mt-7 text-muted-foreground text-sm">
              The journey file link was sent to the email on this appointment.
            </p>
          )}
          <Link
            className="clinic-action mt-4 rounded-full bg-emerald-700 font-semibold text-white"
            to="/"
          >
            Return home
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="px-5 py-8 sm:px-8 lg:py-14">
      <div className="mx-auto max-w-6xl">
        <div className="mb-9">
          <p className="font-semibold text-emerald-700 text-sm">
            {loaderData.clinic.name.toUpperCase()}
          </p>
          <h1 className="mt-2 font-semibold text-4xl tracking-tight">
            Book your appointment
          </h1>
          {loaderData.clinic.address ? (
            <p className="mt-2 flex items-center gap-2 text-muted-foreground">
              <MapPin className="size-4" /> {loaderData.clinic.address}
            </p>
          ) : null}
          <Link
            className="mt-3 inline-flex text-emerald-800 text-sm underline"
            to={`/clinics/${loaderData.clinic.slug}`}
          >
            Clinic page
          </Link>
        </div>
        {actionData && "error" in actionData ? (
          <p className="mb-4 text-destructive text-sm" role="alert">
            {actionData.error}
          </p>
        ) : null}
        <div className="grid gap-7 lg:grid-cols-[1fr_360px]">
          <div className="space-y-6">
            <section className="rounded-3xl border p-6">
              <h2 className="font-semibold text-xl">1. Choose your doctor</h2>
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {loaderData.doctors.map((doctor) => (
                  <Link
                    className={`rounded-2xl border p-4 text-left transition ${
                      selected?.id === doctor.id
                        ? "border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600 dark:bg-emerald-950"
                        : "hover:bg-muted"
                    }`}
                    key={doctor.id}
                    to={`/book/${loaderData.clinic.slug}?doctorId=${doctor.id}&date=${loaderData.selectedDate}`}
                  >
                    <div className="flex size-11 items-center justify-center rounded-xl bg-emerald-100 font-semibold text-emerald-800">
                      {initialsForName(doctor.name)}
                    </div>
                    <p className="mt-3 font-semibold text-sm">{doctor.name}</p>
                    <p className="text-muted-foreground text-xs">
                      {doctor.specialty}
                    </p>
                    <p className="mt-2 font-medium text-sm">
                      {formatFee(doctor.fee)} visit
                    </p>
                  </Link>
                ))}
              </div>
            </section>
            <section className="rounded-3xl border p-6">
              <h2 className="font-semibold text-xl">2. Pick a date & time</h2>
              <div className="mt-5 grid grid-cols-4 gap-2 sm:grid-cols-7">
                {loaderData.dates.map((item) => (
                  <Link
                    className={`rounded-xl py-3 text-center ${
                      loaderData.selectedDate === item.iso
                        ? "bg-emerald-700 text-white"
                        : "bg-muted/60 hover:bg-muted"
                    }`}
                    key={item.iso}
                    to={`/book/${loaderData.clinic.slug}?doctorId=${loaderData.selectedDoctorId}&date=${item.iso}`}
                  >
                    <span className="block text-xs opacity-75">
                      {item.weekday}
                    </span>
                    <strong className="mt-1 block">{item.day}</strong>
                  </Link>
                ))}
              </div>
              <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {loaderData.slots.length === 0 ? (
                  <p className="col-span-full text-muted-foreground text-sm">
                    No open slots for this doctor on the selected day.
                  </p>
                ) : (
                  loaderData.slots.map((item) => (
                    <a
                      className="rounded-xl border py-2.5 text-center text-sm hover:bg-muted"
                      href={"#book-form"}
                      key={item}
                    >
                      {item}
                    </a>
                  ))
                )}
              </div>
            </section>
          </div>
          <aside
            className="h-fit rounded-3xl border p-6 shadow-sm lg:sticky lg:top-6"
            id="book-form"
          >
            <h2 className="font-semibold text-xl">Appointment summary</h2>
            {selected ? (
              <div className="mt-5 flex gap-3">
                <div className="flex size-11 items-center justify-center rounded-xl bg-emerald-100 font-semibold text-emerald-800">
                  {initialsForName(selected.name)}
                </div>
                <div>
                  <p className="font-semibold text-sm">{selected.name}</p>
                  <p className="text-muted-foreground text-xs">
                    {selected.specialty}
                  </p>
                </div>
              </div>
            ) : null}
            <Form className="mt-5 grid gap-3" method="post">
              <AuthenticityTokenInput />
              <HoneypotInputs />
              <input
                name="doctorId"
                type="hidden"
                value={loaderData.selectedDoctorId}
              />
              <input
                name="date"
                type="hidden"
                value={loaderData.selectedDate}
              />
              <div className="grid gap-2">
                <Label htmlFor="time">Time</Label>
                <select
                  className="h-10 rounded-md border bg-background px-3 text-sm"
                  id="time"
                  name="time"
                  required
                >
                  {loaderData.slots.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="patientName">Your name</Label>
                <Input id="patientName" name="patientName" required />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="patientEmail">Email</Label>
                <Input
                  id="patientEmail"
                  name="patientEmail"
                  required
                  type="email"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="patientPhone">Phone</Label>
                <Input id="patientPhone" name="patientPhone" type="tel" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="reason">Reason</Label>
                <Input id="reason" name="reason" placeholder="Consultation" />
              </div>
              <div className="my-2 space-y-3 border-y py-5 text-sm">
                <div className="flex items-center gap-3">
                  <CalendarDays className="size-4 text-emerald-700" />
                  <span>{loaderData.selectedDate}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    Consultation fee
                  </span>
                  <strong>{formatFee(selected?.fee ?? 0)}</strong>
                </div>
              </div>
              <button
                className={`w-full rounded-2xl border p-4 text-left ${prepay ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950" : ""}`}
                onClick={() => setPrepay(true)}
                type="button"
              >
                <span className="flex items-center gap-2 font-semibold text-sm">
                  <CreditCard className="size-4" /> Pay now{" "}
                  <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] text-white">
                    PRIORITY
                  </span>
                </span>
                <span className="mt-1 block text-muted-foreground text-xs">
                  Secure your place in the priority queue
                </span>
              </button>
              <button
                className={`w-full rounded-2xl border p-4 text-left ${prepay ? "" : "border-emerald-600 bg-emerald-50 dark:bg-emerald-950"}`}
                onClick={() => setPrepay(false)}
                type="button"
              >
                <span className="font-semibold text-sm">Pay at the clinic</span>
                <span className="mt-1 block text-muted-foreground text-xs">
                  Standard queue position
                </span>
              </button>
              <input name="payNow" type="hidden" value={prepay ? "1" : "0"} />
              <Button
                className="clinic-action mt-2 h-12 w-full rounded-full"
                type="submit"
              >
                {prepay
                  ? `Pay ${formatFee(selected?.fee ?? 0)} & confirm`
                  : "Confirm appointment"}
              </Button>
              <p className="flex items-center justify-center gap-1.5 text-muted-foreground text-xs">
                <ShieldCheck className="size-4" /> Secure booking and payment
              </p>
            </Form>
          </aside>
        </div>
      </div>
    </main>
  );
}
