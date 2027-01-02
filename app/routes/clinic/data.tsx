import { Form, redirect, useLoaderData } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { HoneypotInputs } from "remix-utils/honeypot/react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import {
  clinicHasPermission,
  requireCompletedClinic,
} from "~/lib/clinic.server";
import {
  assertClinicDataWriteAccess,
  handleClinicDataIntent,
} from "~/lib/clinic-data.server";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import { checkHoneypot } from "~/lib/honeypot.server";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/data";

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

export async function loader({ request }: Route.LoaderArgs) {
  const membership = await requireCompletedClinic(request);
  const [clinic, doctors, patients, appointments] = await Promise.all([
    prisma.clinic.findUniqueOrThrow({
      where: { id: membership.clinic.id },
      omit: { heroBytes: true, logoBytes: true },
      include: {
        type: true,
        businessHours: { orderBy: { weekday: "asc" } },
        organisation: { select: { name: true } },
      },
    }),
    prisma.doctor.findMany({
      where: { organisationId: membership.organisationId },
      include: { availability: true, holidays: true },
      orderBy: { name: "asc" },
    }),
    prisma.patient.findMany({
      where: { organisationId: membership.organisationId },
      orderBy: { name: "asc" },
    }),
    prisma.appointment.findMany({
      where: { organisationId: membership.organisationId },
      include: { doctor: true, patient: true },
      orderBy: { startsAt: "asc" },
    }),
  ]);
  return {
    clinic,
    doctors,
    patients,
    appointments,
    canManageDoctors: clinicHasPermission(membership, "create:doctor:any"),
    canDeleteDoctors: clinicHasPermission(membership, "delete:doctor:any"),
    canEditAvailability: clinicHasPermission(membership, "update:doctor:any"),
    canCreatePatient: clinicHasPermission(membership, "create:patient:any"),
    canDeletePatient: clinicHasPermission(membership, "delete:patient:any"),
    canUpdateAppointment: clinicHasPermission(
      membership,
      "update:appointment:any"
    ),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const membership = await requireCompletedClinic(request);
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  checkHoneypot(formData);
  const intent = String(formData.get("intent"));
  assertClinicDataWriteAccess({ intent, permissions: membership.permissions });
  const result = await handleClinicDataIntent({
    formData,
    organisationId: membership.organisationId,
  });
  if (result) {
    return result;
  }
  return redirect("/clinic/data");
}

export default function ClinicDataRoute({ actionData }: Route.ComponentProps) {
  const {
    clinic,
    doctors,
    patients,
    appointments,
    canManageDoctors,
    canDeleteDoctors,
    canEditAvailability,
    canCreatePatient,
    canDeletePatient,
    canUpdateAppointment,
  } = useLoaderData<typeof loader>();
  return (
    <main className="container mx-auto grid gap-8 py-10">
      <div>
        <p className="text-muted-foreground text-sm">
          {clinic.type?.name ?? "Clinic"}
        </p>
        <h1 className="font-bold text-3xl">
          Customize {clinic.organisation.name}
        </h1>
        <p className="mt-2 text-muted-foreground">
          Your onboarding data is editable. Changes apply only to this clinic.
        </p>
      </div>
      {actionData && "error" in actionData ? (
        <p className="text-destructive text-sm" role="alert">
          {actionData.error}
        </p>
      ) : null}
      <section className="grid gap-4 rounded-xl border bg-card p-5">
        <h2 className="font-semibold text-xl">Add doctor</h2>
        {canManageDoctors ? (
          <Form className="grid gap-3 sm:grid-cols-4" method="post">
            <AuthenticityTokenInput />
            <HoneypotInputs />
            <input name="intent" type="hidden" value="create-doctor" />
            <Input name="name" placeholder="Doctor name" required />
            <Input name="specialty" placeholder="Specialty" />
            <Input name="email" placeholder="Email" type="email" />
            <Input name="consultationFee" placeholder="Fee" type="number" />
            <Button className="clinic-action" type="submit">
              Add doctor
            </Button>
          </Form>
        ) : null}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Specialty</TableHead>
              <TableHead>Fee</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {doctors.map((doctor) => (
              <TableRow key={doctor.id}>
                <TableCell>{doctor.name}</TableCell>
                <TableCell>{doctor.specialty}</TableCell>
                <TableCell>{doctor.consultationFee}</TableCell>
                <TableCell>
                  {canDeleteDoctors ? (
                    <Form method="post">
                      <AuthenticityTokenInput />
                      <HoneypotInputs />
                      <input
                        name="intent"
                        type="hidden"
                        value="delete-doctor"
                      />
                      <input name="id" type="hidden" value={doctor.id} />
                      <Button
                        className="clinic-action"
                        size="sm"
                        type="submit"
                        variant="destructive"
                      >
                        Delete
                      </Button>
                    </Form>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
      <section className="grid gap-4 rounded-xl border bg-card p-5">
        <h2 className="font-semibold text-xl">Doctor availability</h2>
        {canEditAvailability ? (
          <Form className="grid gap-3 sm:grid-cols-5" method="post">
            <AuthenticityTokenInput />
            <HoneypotInputs />
            <input name="intent" type="hidden" value="create-availability" />
            <select
              className="h-10 rounded-md border bg-background px-3 text-sm"
              name="doctorId"
              required
            >
              {doctors.map((doctor) => (
                <option key={doctor.id} value={doctor.id}>
                  {doctor.name}
                </option>
              ))}
            </select>
            <Input name="weekday" placeholder="Weekday 0–6" type="number" />
            <Input defaultValue="08:30" name="startsAt" type="time" />
            <Input defaultValue="17:30" name="endsAt" type="time" />
            <Button className="clinic-action" type="submit">
              Add hours
            </Button>
          </Form>
        ) : null}
        {doctors.flatMap((doctor) =>
          doctor.availability.map((availability) => (
            <div
              className="flex items-center justify-between border-t pt-3 text-sm"
              key={availability.id}
            >
              <span>
                {doctor.name} · day {availability.weekday} ·{" "}
                {availability.startsAt}–{availability.endsAt}
              </span>
              {canEditAvailability ? (
                <Form method="post">
                  <AuthenticityTokenInput />
                  <HoneypotInputs />
                  <input
                    name="intent"
                    type="hidden"
                    value="delete-availability"
                  />
                  <input name="id" type="hidden" value={availability.id} />
                  <Button
                    className="clinic-action"
                    size="sm"
                    type="submit"
                    variant="destructive"
                  >
                    Delete
                  </Button>
                </Form>
              ) : null}
            </div>
          ))
        )}
      </section>
      <section className="grid gap-4 rounded-xl border bg-card p-5">
        <h2 className="font-semibold text-xl">Add patient</h2>
        {canCreatePatient ? (
          <Form className="grid gap-3 sm:grid-cols-4" method="post">
            <AuthenticityTokenInput />
            <HoneypotInputs />
            <input name="intent" type="hidden" value="create-patient" />
            <Input name="name" placeholder="Patient name" required />
            <Input name="email" placeholder="Email" type="email" />
            <Input name="phone" placeholder="Phone" />
            <Button className="clinic-action" type="submit">
              Add patient
            </Button>
          </Form>
        ) : null}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {patients.map((patient) => (
              <TableRow key={patient.id}>
                <TableCell>{patient.name}</TableCell>
                <TableCell>{patient.email ?? "—"}</TableCell>
                <TableCell>{patient.phone ?? "—"}</TableCell>
                <TableCell>
                  {canDeletePatient ? (
                    <Form method="post">
                      <AuthenticityTokenInput />
                      <HoneypotInputs />
                      <input
                        name="intent"
                        type="hidden"
                        value="delete-patient"
                      />
                      <input name="id" type="hidden" value={patient.id} />
                      <Button
                        className="clinic-action"
                        size="sm"
                        type="submit"
                        variant="destructive"
                      >
                        Delete
                      </Button>
                    </Form>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
      <section className="grid gap-4 rounded-xl border bg-card p-5">
        <h2 className="font-semibold text-xl">Edit appointments</h2>
        {appointments.map((appointment) => (
          <Form
            className="grid gap-3 border-b pb-4 sm:grid-cols-5"
            key={appointment.id}
            method="post"
          >
            <AuthenticityTokenInput />
            <HoneypotInputs />
            <input name="intent" type="hidden" value="update-appointment" />
            <input name="id" type="hidden" value={appointment.id} />
            <div>
              <Label htmlFor={`reason-${appointment.id}`}>Reason</Label>
              <Input
                defaultValue={appointment.reason ?? ""}
                id={`reason-${appointment.id}`}
                name="reason"
              />
            </div>
            <div>
              <Label htmlFor={`start-${appointment.id}`}>Starts</Label>
              <Input
                defaultValue={appointment.startsAt.toISOString().slice(0, 16)}
                id={`start-${appointment.id}`}
                name="startsAt"
                type="datetime-local"
              />
            </div>
            <div>
              <Label htmlFor={`end-${appointment.id}`}>Ends</Label>
              <Input
                defaultValue={appointment.endsAt.toISOString().slice(0, 16)}
                id={`end-${appointment.id}`}
                name="endsAt"
                type="datetime-local"
              />
            </div>
            <div>
              <Label htmlFor={`status-${appointment.id}`}>Status</Label>
              <Input
                defaultValue={appointment.status}
                id={`status-${appointment.id}`}
                name="status"
              />
            </div>
            <div className="self-end">
              <p className="mb-2 text-muted-foreground text-sm">
                {appointment.patient.name} · {appointment.doctor.name}
              </p>
              {canUpdateAppointment ? (
                <Button className="clinic-action" type="submit">
                  Save
                </Button>
              ) : null}
            </div>
          </Form>
        ))}
      </section>
    </main>
  );
}
