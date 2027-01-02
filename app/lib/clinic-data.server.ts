import { data } from "react-router";
import { isAppointmentStatus } from "~/lib/clinic";
import { clinicHasPermission } from "~/lib/clinic.server";
import { prisma } from "~/lib/db.server";
import type { OrgPermissionString } from "~/lib/organisation.server";

const INTENT_PERMISSIONS: Record<string, OrgPermissionString> = {
  "create-doctor": "create:doctor:any",
  "update-doctor": "update:doctor:any",
  "delete-doctor": "delete:doctor:any",
  "create-availability": "update:doctor:any",
  "delete-availability": "update:doctor:any",
  "create-patient": "create:patient:any",
  "update-patient": "update:patient:any",
  "delete-patient": "delete:patient:any",
  "update-appointment": "update:appointment:any",
};

export function assertClinicDataWriteAccess({
  intent,
  permissions,
}: {
  intent: string;
  permissions: Array<{ action: string; entity: string; access: string }>;
}) {
  const required = INTENT_PERMISSIONS[intent];
  if (!required) {
    throw new Response("Clinic access denied", { status: 403 });
  }
  if (!clinicHasPermission({ permissions }, required)) {
    throw new Response("Clinic access denied", { status: 403 });
  }
}

export async function handleClinicDataIntent({
  formData,
  organisationId,
}: {
  formData: FormData;
  organisationId: string;
}) {
  const intent = String(formData.get("intent"));
  const id = String(formData.get("id") || "");
  const name = String(formData.get("name") || "").trim();

  if (intent === "create-doctor" || intent === "update-doctor") {
    return saveDoctor({ formData, id, intent, name, organisationId });
  }
  if (intent === "delete-doctor") {
    return deleteDoctor({ id, organisationId });
  }
  if (intent === "create-patient" || intent === "update-patient") {
    return savePatient({ formData, id, intent, name, organisationId });
  }
  if (intent === "create-availability") {
    return createAvailability({ formData, organisationId });
  }
  if (intent === "delete-availability") {
    await prisma.availability.deleteMany({
      where: { id, doctor: { organisationId } },
    });
    return null;
  }
  if (intent === "delete-patient") {
    return deletePatient({ id, organisationId });
  }
  if (intent === "update-appointment") {
    return updateAppointment({ formData, id, organisationId });
  }
  return null;
}

async function saveDoctor({
  formData,
  id,
  intent,
  name,
  organisationId,
}: {
  formData: FormData;
  id: string;
  intent: string;
  name: string;
  organisationId: string;
}) {
  if (!name) {
    return data({ error: "Doctor name is required." }, { status: 400 });
  }
  const doctorData = {
    name,
    email: String(formData.get("email") || "") || null,
    specialty: String(formData.get("specialty") || "General Medicine"),
    consultationFee: Number(formData.get("consultationFee") || 0),
  };
  if (intent === "create-doctor") {
    await prisma.doctor.create({
      data: { ...doctorData, organisationId },
    });
    return null;
  }
  await prisma.doctor.updateMany({
    where: { id, organisationId },
    data: doctorData,
  });
  return null;
}

async function deleteDoctor({
  id,
  organisationId,
}: {
  id: string;
  organisationId: string;
}) {
  const appointmentCount = await prisma.appointment.count({
    where: { doctorId: id, organisationId },
  });
  if (appointmentCount > 0) {
    await prisma.doctor.updateMany({
      where: { id, organisationId },
      data: { active: false },
    });
    return null;
  }
  await prisma.doctor.deleteMany({
    where: { id, organisationId },
  });
  return null;
}

async function savePatient({
  formData,
  id,
  intent,
  name,
  organisationId,
}: {
  formData: FormData;
  id: string;
  intent: string;
  name: string;
  organisationId: string;
}) {
  if (!name) {
    return data({ error: "Patient name is required." }, { status: 400 });
  }
  const patientData = {
    name,
    email: String(formData.get("email") || "") || null,
    phone: String(formData.get("phone") || "") || null,
  };
  if (intent === "create-patient") {
    await prisma.patient.create({
      data: { ...patientData, organisationId },
    });
    return null;
  }
  await prisma.patient.updateMany({
    where: { id, organisationId },
    data: patientData,
  });
  return null;
}

async function createAvailability({
  formData,
  organisationId,
}: {
  formData: FormData;
  organisationId: string;
}) {
  const doctorId = String(formData.get("doctorId"));
  const doctor = await prisma.doctor.findFirst({
    where: { id: doctorId, organisationId },
    select: { id: true },
  });
  if (!doctor) {
    return data(
      { error: "Doctor does not belong to this clinic." },
      { status: 400 }
    );
  }
  await prisma.availability.create({
    data: {
      doctorId,
      weekday: Number(formData.get("weekday") || 1),
      startsAt: String(formData.get("startsAt") || "08:30"),
      endsAt: String(formData.get("endsAt") || "17:30"),
    },
  });
  return null;
}

async function deletePatient({
  id,
  organisationId,
}: {
  id: string;
  organisationId: string;
}) {
  const appointmentCount = await prisma.appointment.count({
    where: { patientId: id, organisationId },
  });
  if (appointmentCount > 0) {
    return data(
      { error: "This patient has appointments and cannot be deleted." },
      { status: 409 }
    );
  }
  await prisma.patient.deleteMany({
    where: { id, organisationId },
  });
  return null;
}

async function updateAppointment({
  formData,
  id,
  organisationId,
}: {
  formData: FormData;
  id: string;
  organisationId: string;
}) {
  const status = String(formData.get("status") || "CONFIRMED");
  if (!isAppointmentStatus(status)) {
    return data({ error: "Invalid appointment status." }, { status: 400 });
  }
  await prisma.appointment.updateMany({
    where: { id, organisationId },
    data: {
      reason: String(formData.get("reason") || "") || null,
      status,
      startsAt: new Date(String(formData.get("startsAt"))),
      endsAt: new Date(String(formData.get("endsAt"))),
    },
  });
  return null;
}
