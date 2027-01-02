import { redirect } from "react-router";
import { requireUserId } from "~/lib/auth/auth.server";
import {
  DEFAULT_CLINIC_TYPES,
  formatMinutesAsTime,
  isAppointmentStatus,
  parseTimeToMinutes,
  SLOT_MINUTES,
} from "~/lib/clinic";
import { type ParsedPatientRow, parsePatientCsv } from "~/lib/clinic-csv";
import { attachAppointmentToJourney } from "~/lib/clinic-journey.server";
import { prisma } from "~/lib/db.server";
import { ORG_ROLE_MEMBER, ORG_ROLE_OWNER } from "~/lib/organisation";
import {
  ensureOrganisationRolesForOrganisation,
  type OrgPermissionString,
  revokeMemberClinicPermissions,
  slugifyOrganisationName,
} from "~/lib/organisation.server";

const TEMPLATE_DOCTORS = [
  {
    name: "Dr. Maya Chen",
    specialty: "General Medicine",
    consultationFee: 120,
    email: "junior.doctor@harbor.example.com",
  },
  {
    name: "Dr. Noah Williams",
    specialty: "Cardiology",
    consultationFee: 160,
    email: "senior.doctor@harbor.example.com",
  },
  {
    name: "Dr. Sofia Patel",
    specialty: "Pediatrics",
    consultationFee: 140,
  },
] as const;

const TEMPLATE_PATIENTS = [
  { name: "Emma Thompson", email: "emma@example.com" },
  { name: "Liam Brooks", email: "liam@example.com" },
  { name: "Ava Robinson", email: "ava@example.com" },
] as const;

export interface ClinicMembershipContext {
  clinic: {
    address: string | null;
    email: string | null;
    id: string;
    onboardingDone: boolean;
    phone: string | null;
    timezone: string;
    type: { name: string; slug: string } | null;
  };
  isOwner: boolean;
  organisation: { id: string; name: string; slug: string };
  organisationId: string;
  permissions: Array<{ action: string; entity: string; access: string }>;
  roleName: string;
  userId: string;
}

export function clinicHasPermission(
  membership: Pick<ClinicMembershipContext, "permissions">,
  permission: OrgPermissionString
) {
  const [action, entity, access] = permission.split(":");
  return membership.permissions.some(
    (item) =>
      item.action === action &&
      item.entity === entity &&
      (access ? item.access === access : item.access === "any")
  );
}

export async function ensureClinicTypes() {
  await Promise.all(
    DEFAULT_CLINIC_TYPES.map((type) =>
      prisma.clinicType.upsert({
        where: { slug: type.slug },
        update: { name: type.name, description: type.description },
        create: type,
      })
    )
  );
}

export async function getClinicMembershipForUser(userId: string) {
  const membership = await prisma.organisationMember.findUnique({
    where: { userId },
    select: {
      role: {
        select: {
          name: true,
          permissions: {
            select: { action: true, entity: true, access: true },
          },
        },
      },
      organisation: {
        select: {
          id: true,
          name: true,
          slug: true,
          clinic: {
            select: {
              id: true,
              email: true,
              phone: true,
              address: true,
              timezone: true,
              onboardingDone: true,
              type: { select: { name: true, slug: true } },
            },
          },
        },
      },
    },
  });
  if (!membership?.organisation.clinic) {
    return null;
  }
  return {
    userId,
    organisationId: membership.organisation.id,
    organisation: {
      id: membership.organisation.id,
      name: membership.organisation.name,
      slug: membership.organisation.slug,
    },
    clinic: membership.organisation.clinic,
    roleName: membership.role.name,
    permissions: membership.role.permissions,
    isOwner: membership.role.name === ORG_ROLE_OWNER,
  } satisfies ClinicMembershipContext;
}

export async function requireClinicPermission(
  request: Request,
  permission: OrgPermissionString
) {
  const membership = await requireCompletedClinic(request);
  if (!clinicHasPermission(membership, permission)) {
    throw new Response("Clinic access denied", { status: 403 });
  }
  return membership;
}

export async function requireClinicMembership(request: Request) {
  const userId = await requireUserId(request);
  const membership = await getClinicMembershipForUser(userId);
  if (!membership) {
    throw redirect("/onboarding/clinic");
  }
  return membership;
}

export async function requireCompletedClinic(request: Request) {
  let membership = await requireClinicMembership(request);
  if (!membership.clinic.onboardingDone) {
    throw redirect("/onboarding/clinic");
  }
  await revokeMemberClinicPermissions(membership.organisationId);
  if (membership.roleName === ORG_ROLE_MEMBER) {
    membership =
      (await getClinicMembershipForUser(membership.userId)) ?? membership;
  }
  if (!clinicHasPermission(membership, "read:clinic:any")) {
    throw new Response("Clinic access denied", { status: 403 });
  }
  return membership;
}

export async function requireClinicOwner(request: Request) {
  const membership = await requireCompletedClinic(request);
  if (!membership.isOwner) {
    throw new Response("Clinic access denied", { status: 403 });
  }
  return membership;
}

export async function getOrganisationMembershipOrRedirect(userId: string) {
  const membership = await prisma.organisationMember.findUnique({
    where: { userId },
    select: {
      role: { select: { name: true } },
      organisation: {
        select: {
          id: true,
          name: true,
          slug: true,
          clinic: { select: { id: true, onboardingDone: true } },
        },
      },
    },
  });
  if (!membership) {
    throw redirect("/onboarding/organisation");
  }
  return {
    ...membership.organisation,
    roleName: membership.role.name,
    isOwner: membership.role.name === ORG_ROLE_OWNER,
  };
}

export async function requireClinicOnboardingOwner(userId: string) {
  const organisation = await getOrganisationMembershipOrRedirect(userId);
  if (!organisation.isOwner) {
    throw new Response("Only the organisation owner can set up the clinic.", {
      status: 403,
    });
  }
  if (organisation.clinic?.onboardingDone) {
    throw redirect("/dashboard");
  }
  return organisation;
}

function defaultBusinessHours(clinicId: string) {
  return Array.from({ length: 7 }, (_, weekday) => ({
    clinicId,
    weekday,
    opensAt: weekday === 0 ? "09:00" : "08:30",
    closesAt: weekday === 0 ? "13:00" : "17:30",
    isOpen: weekday !== 0,
  }));
}

async function seedTemplateClinicData(organisationId: string) {
  const existingDoctors = await prisma.doctor.count({
    where: { organisationId },
  });
  if (existingDoctors > 0) {
    return;
  }

  const doctors = await Promise.all(
    TEMPLATE_DOCTORS.map((doctor) =>
      prisma.doctor.create({
        data: {
          organisationId,
          name: doctor.name,
          specialty: doctor.specialty,
          consultationFee: doctor.consultationFee,
          email: "email" in doctor ? doctor.email : null,
          availability: {
            create: [1, 2, 3, 4, 5].map((weekday) => ({
              weekday,
              startsAt: "08:30",
              endsAt: "17:30",
            })),
          },
        },
      })
    )
  );
  const patients = await Promise.all(
    TEMPLATE_PATIENTS.map((patient) =>
      prisma.patient.create({
        data: {
          organisationId,
          name: patient.name,
          email: patient.email,
        },
      })
    )
  );

  await prisma.appointment.createMany({
    data: patients.map((patient, index) => {
      const start = new Date();
      start.setHours(9 + index, 0, 0, 0);
      const end = new Date(start.getTime() + SLOT_MINUTES * 60 * 1000);
      const doctor = doctors[index % doctors.length] ?? doctors[0];
      if (!doctor) {
        throw new Error("Template doctors were not created.");
      }
      return {
        organisationId,
        doctorId: doctor.id,
        patientId: patient.id,
        startsAt: start,
        endsAt: end,
        reason: "Initial consultation",
        isPriority: index === 0,
        status: index === 0 ? "IN_SESSION" : "CONFIRMED",
      };
    }),
  });
}

export async function upsertClinicProfile({
  organisationId,
  name,
  clinicType,
  email,
  phone,
  address,
  heroBytes,
  heroContentType,
  landingHeadline,
  landingSummary,
  logoBytes,
  logoContentType,
  themeAccent,
  themePrimary,
  website,
}: {
  address?: string;
  clinicType: string;
  email: string;
  heroBytes?: Uint8Array<ArrayBuffer>;
  heroContentType?: string;
  landingHeadline?: string;
  landingSummary?: string;
  logoBytes?: Uint8Array<ArrayBuffer>;
  logoContentType?: string;
  name: string;
  organisationId: string;
  phone?: string;
  themeAccent?: string;
  themePrimary?: string;
  website?: string;
}) {
  await ensureClinicTypes();
  const typeSlug = slugifyOrganisationName(clinicType) || "general";
  const existingType = await prisma.clinicType.findFirst({
    where: { OR: [{ slug: typeSlug }, { name: clinicType }] },
  });
  const type =
    existingType ??
    (await prisma.clinicType.create({
      data: { name: clinicType, slug: typeSlug },
    }));

  await prisma.organisation.update({
    where: { id: organisationId },
    data: { name, supportEmail: email },
  });

  const brandFields = {
    address: address || null,
    email,
    phone: phone || null,
    typeId: type.id,
    website: website || null,
    ...(heroBytes && heroContentType ? { heroBytes, heroContentType } : {}),
    ...(landingHeadline ? { landingHeadline } : {}),
    ...(landingSummary ? { landingSummary } : {}),
    ...(logoBytes && logoContentType ? { logoBytes, logoContentType } : {}),
    ...(themeAccent ? { themeAccent } : {}),
    ...(themePrimary ? { themePrimary } : {}),
  };

  const clinic = await prisma.clinic.upsert({
    where: { organisationId },
    update: brandFields,
    create: {
      organisationId,
      ...brandFields,
      heroBytes: heroBytes ?? null,
      heroContentType: heroContentType ?? null,
      landingHeadline: landingHeadline ?? null,
      landingSummary: landingSummary ?? null,
      logoBytes: logoBytes ?? null,
      logoContentType: logoContentType ?? null,
    },
    include: { businessHours: true },
  });

  if (clinic.businessHours.length === 0) {
    await prisma.businessHour.createMany({
      data: defaultBusinessHours(clinic.id),
    });
  }

  await seedTemplateClinicData(organisationId);
  return prisma.clinic.findUniqueOrThrow({
    where: { id: clinic.id },
    include: { businessHours: { orderBy: { weekday: "asc" } }, type: true },
  });
}

export async function updateClinicHours(
  clinicId: string,
  hours: Array<{
    closesAt: string;
    isOpen: boolean;
    opensAt: string;
    weekday: number;
  }>
) {
  await Promise.all(
    hours.map((hour) =>
      prisma.businessHour.upsert({
        where: { clinicId_weekday: { clinicId, weekday: hour.weekday } },
        update: {
          opensAt: hour.opensAt,
          closesAt: hour.closesAt,
          isOpen: hour.isOpen,
        },
        create: { clinicId, ...hour },
      })
    )
  );
}

export async function completeClinicOnboarding(
  clinicId: string,
  organisationId: string
) {
  await ensureOrganisationRolesForOrganisation(organisationId);
  await prisma.clinic.update({
    where: { id: clinicId },
    data: { onboardingDone: true },
  });
}

export async function importPatientsForOrganisation({
  csvText,
  fileName,
  organisationId,
}: {
  csvText: string;
  fileName: string;
  organisationId: string;
}) {
  const patients = parsePatientCsv(csvText);
  return createPatientsSkippingDuplicates({
    fileName,
    organisationId,
    patients,
  });
}

export async function createPatientsSkippingDuplicates({
  fileName,
  organisationId,
  patients,
}: {
  fileName: string;
  organisationId: string;
  patients: ParsedPatientRow[];
}) {
  const existing = await prisma.patient.findMany({
    where: { organisationId },
    select: { name: true, email: true },
  });
  const existingKeys = new Set(
    existing.map(
      (patient) => `${patient.name.toLowerCase()}::${patient.email ?? ""}`
    )
  );
  const newPatients = patients.filter((patient) => {
    const key = `${patient.name.toLowerCase()}::${patient.email ?? ""}`;
    if (existingKeys.has(key)) {
      return false;
    }
    existingKeys.add(key);
    return true;
  });

  if (newPatients.length > 0) {
    await prisma.patient.createMany({
      data: newPatients.map((patient) => ({
        ...patient,
        organisationId,
        importedFrom: fileName,
      })),
    });
  }

  return {
    imported: newPatients.length,
    skipped: patients.length - newPatients.length,
  };
}

function overlaps(startA: Date, endA: Date, startB: Date, endB: Date) {
  return startA < endB && startB < endA;
}

export async function listBookableClinics() {
  return prisma.clinic.findMany({
    where: { onboardingDone: true },
    select: {
      address: true,
      email: true,
      phone: true,
      organisation: { select: { name: true, slug: true } },
      type: { select: { name: true } },
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function getPublicClinicBySlug(slug: string) {
  return prisma.clinic.findFirst({
    where: { onboardingDone: true, organisation: { slug } },
    omit: { heroBytes: true, logoBytes: true },
    include: {
      organisation: { select: { id: true, name: true, slug: true } },
      businessHours: { orderBy: { weekday: "asc" } },
      type: true,
    },
  });
}

export async function listAvailableSlots({
  date,
  doctorId,
  organisationId,
}: {
  date: Date;
  doctorId: string;
  organisationId: string;
}) {
  const doctor = await prisma.doctor.findFirst({
    where: { id: doctorId, organisationId, active: true },
    include: {
      availability: true,
      holidays: true,
    },
  });
  if (!doctor) {
    return [];
  }

  const clinic = await prisma.clinic.findUnique({
    where: { organisationId },
    include: { businessHours: true },
  });
  if (!clinic) {
    return [];
  }

  const weekday = date.getDay();
  const hours = clinic.businessHours.find((hour) => hour.weekday === weekday);
  const availability = doctor.availability.find(
    (slot) => slot.weekday === weekday && slot.isActive
  );
  if (!(hours?.isOpen && availability)) {
    return [];
  }

  const dayStart = new Date(date);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);

  const onHoliday = doctor.holidays.some((holiday) =>
    overlaps(dayStart, dayEnd, holiday.startsAt, holiday.endsAt)
  );
  if (onHoliday) {
    return [];
  }

  const booked = await prisma.appointment.findMany({
    where: {
      doctorId,
      startsAt: { gte: dayStart, lt: dayEnd },
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
    },
    select: { startsAt: true, endsAt: true },
  });

  const startMinutes = Math.max(
    parseTimeToMinutes(hours.opensAt),
    parseTimeToMinutes(availability.startsAt)
  );
  const endMinutes = Math.min(
    parseTimeToMinutes(hours.closesAt),
    parseTimeToMinutes(availability.endsAt)
  );

  const slots: Array<{ endsAt: Date; label: string; startsAt: Date }> = [];
  for (
    let minutes = startMinutes;
    minutes + SLOT_MINUTES <= endMinutes;
    minutes += SLOT_MINUTES
  ) {
    const startsAt = new Date(dayStart);
    startsAt.setHours(0, minutes, 0, 0);
    const endsAt = new Date(startsAt.getTime() + SLOT_MINUTES * 60 * 1000);
    if (startsAt.getTime() < Date.now()) {
      continue;
    }
    const taken = booked.some((appointment) =>
      overlaps(startsAt, endsAt, appointment.startsAt, appointment.endsAt)
    );
    if (!taken) {
      slots.push({
        startsAt,
        endsAt,
        label: formatMinutesAsTime(minutes),
      });
    }
  }
  return slots;
}

export async function bookAppointment({
  date,
  doctorId,
  organisationId,
  patientEmail,
  patientName,
  patientPhone,
  reason,
  time,
}: {
  date: string;
  doctorId: string;
  organisationId: string;
  patientEmail: string;
  patientName: string;
  patientPhone?: string;
  reason?: string;
  time: string;
}) {
  const doctor = await prisma.doctor.findFirst({
    where: { id: doctorId, organisationId, active: true },
  });
  if (!doctor) {
    throw new Error("That doctor is not available for booking.");
  }

  const day = new Date(`${date}T00:00:00`);
  const slots = await listAvailableSlots({
    date: day,
    doctorId,
    organisationId,
  });
  const slot = slots.find((item) => item.label === time);
  if (!slot) {
    throw new Error("That time is no longer available.");
  }

  const existingPatient = await prisma.patient.findFirst({
    where: {
      organisationId,
      email: { equals: patientEmail, mode: "insensitive" },
      name: { equals: patientName, mode: "insensitive" },
    },
  });
  const patient =
    existingPatient ??
    (await prisma.patient.create({
      data: {
        organisationId,
        name: patientName,
        email: patientEmail,
        phone: patientPhone || null,
      },
    }));

  const appointment = await prisma.appointment.create({
    data: {
      organisationId,
      doctorId,
      patientId: patient.id,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      reason: reason || "Consultation",
      isPriority: false,
      status: "CONFIRMED",
      payment: {
        create: {
          amount: doctor.consultationFee,
          currency: "USD",
          status: "PENDING",
        },
      },
    },
    include: { doctor: true, patient: true, payment: true },
  });

  await attachAppointmentToJourney(appointment.id);
  return { appointment, createdPatient: !existingPatient };
}

export async function listClinicBookingSlots(organisationId: string) {
  const doctors = await prisma.doctor.findMany({
    where: { organisationId, active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  const dates = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() + index);
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
  });

  const groups = await Promise.all(
    doctors.flatMap((doctor) =>
      dates.map(async (date) => {
        const slots = await listAvailableSlots({
          date: new Date(`${date}T00:00:00`),
          doctorId: doctor.id,
          organisationId,
        });
        return slots.map((slot) => ({
          doctorId: doctor.id,
          doctorName: doctor.name,
          date,
          time: slot.label,
        }));
      })
    )
  );
  return groups.flat();
}

export async function bookExistingPatientAppointment({
  date,
  doctorId,
  organisationId,
  patientId,
  reason,
  time,
}: {
  date: string;
  doctorId: string;
  organisationId: string;
  patientId: string;
  reason?: string;
  time: string;
}) {
  const patient = await prisma.patient.findFirst({
    where: { id: patientId, organisationId },
    select: { id: true },
  });
  if (!patient) {
    throw new Error("Choose a patient from this clinic.");
  }

  const doctor = await prisma.doctor.findFirst({
    where: { id: doctorId, organisationId, active: true },
  });
  if (!doctor) {
    throw new Error("That doctor is not available for booking.");
  }

  const day = new Date(`${date}T00:00:00`);
  const slots = await listAvailableSlots({
    date: day,
    doctorId,
    organisationId,
  });
  const slot = slots.find((item) => item.label === time);
  if (!slot) {
    throw new Error("That time is no longer available.");
  }

  const appointment = await prisma.appointment.create({
    data: {
      organisationId,
      doctorId,
      patientId: patient.id,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      reason: reason || "Consultation",
      isPriority: false,
      status: "CONFIRMED",
      payment: {
        create: {
          amount: doctor.consultationFee,
          currency: "USD",
          status: "PENDING",
        },
      },
    },
    include: { doctor: true, patient: true, payment: true },
  });
  await attachAppointmentToJourney(appointment.id);
  return appointment;
}

export async function getPublicAppointmentConfirmation({
  appointmentId,
  organisationId,
}: {
  appointmentId: string;
  organisationId: string;
}) {
  return prisma.appointment.findFirst({
    where: { id: appointmentId, organisationId },
    include: { doctor: true, payment: true },
  });
}

export async function markAppointmentPaymentPaid({
  appointmentPaymentId,
  providerId,
}: {
  appointmentPaymentId: string;
  providerId: string;
}) {
  const payment = await prisma.appointmentPayment.findUnique({
    where: { id: appointmentPaymentId },
    select: { id: true, appointmentId: true, status: true },
  });
  if (!payment) {
    return;
  }
  if (payment.status === "PAID") {
    return;
  }

  await prisma.$transaction([
    prisma.appointmentPayment.update({
      where: { id: payment.id },
      data: {
        status: "PAID",
        paidAt: new Date(),
        providerId,
      },
    }),
    prisma.appointment.update({
      where: { id: payment.appointmentId },
      data: { isPriority: true },
    }),
  ]);
}

export async function updateAppointmentStatus({
  appointmentId,
  followUpAt,
  notes,
  oneTimeVisit,
  organisationId,
  outcome,
  status,
}: {
  appointmentId: string;
  followUpAt?: Date | null;
  notes?: string;
  oneTimeVisit?: boolean;
  organisationId: string;
  outcome?: string;
  status: string;
}) {
  if (!isAppointmentStatus(status)) {
    throw new Error("Invalid appointment status.");
  }

  const appointment = await prisma.appointment.findFirst({
    where: { id: appointmentId, organisationId },
    select: { id: true },
  });
  if (!appointment) {
    throw new Error("Appointment not found for this clinic.");
  }

  await prisma.appointment.update({
    where: { id: appointment.id },
    data: {
      status,
      oneTimeVisit: oneTimeVisit ?? undefined,
      followUpAt: followUpAt === undefined ? undefined : followUpAt,
      visitNote:
        notes || outcome
          ? {
              upsert: {
                create: { notes: notes ?? null, outcome: outcome ?? null },
                update: { notes: notes ?? null, outcome: outcome ?? null },
              },
            }
          : undefined,
    },
  });
}
