import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scryptSync,
} from "node:crypto";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createElement } from "react";
import { JourneyBillEmail } from "~/components/mails/journey-bill-email";
import { JourneyLinkEmail } from "~/components/mails/journey-link-email";
import { formatFee } from "~/lib/clinic";
import type { ClinicMembershipContext } from "~/lib/clinic.server";
import { loadClinicBrand } from "~/lib/clinic-brand.server";
import { buildJourneyInvoicePdf } from "~/lib/clinic-journey-pdf.server";
import { prisma } from "~/lib/db.server";
import { sendEmail } from "~/lib/email.server";
import {
  ORG_ROLE_JUNIOR_DOCTOR,
  ORG_ROLE_SENIOR_DOCTOR,
} from "~/lib/organisation";

const TOKEN_BYTES = 32;
const MAX_REPORT_BYTES = 4_000_000;
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46] as const;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47] as const;
const JPEG_MAGIC = [0xff, 0xd8, 0xff] as const;

export const JOURNEY_STEP_KINDS = [
  "APPOINTMENT",
  "DIAGNOSIS",
  "TEST",
  "REPORT",
  "MEDICINE",
  "SURGERY",
  "HOSPITALIZATION",
] as const;

export type JourneyStepKind = (typeof JOURNEY_STEP_KINDS)[number];

function hashJourneyToken(rawToken: string) {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

function createJourneyToken() {
  return `jy_${randomBytes(TOKEN_BYTES).toString("base64url")}`;
}

function journeyKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error("SESSION_SECRET is required for journey links.");
  }
  return scryptSync(secret, "careflow-journey-token", 32);
}

function sealJourneyToken(rawToken: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", journeyKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(rawToken, "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString(
    "base64url"
  );
}

export function openJourneyToken(tokenCipher: string) {
  const packed = Buffer.from(tokenCipher, "base64url");
  const iv = packed.subarray(0, 12);
  const tag = packed.subarray(12, 28);
  const encrypted = packed.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", journeyKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(
    "utf8"
  );
}

export function journeyPatientPath(tokenCipher: string) {
  return `/journeys/${openJourneyToken(tokenCipher)}`;
}

function isTreatingDoctorRole(roleName: string) {
  return (
    roleName === ORG_ROLE_JUNIOR_DOCTOR || roleName === ORG_ROLE_SENIOR_DOCTOR
  );
}

export async function journeyAccessWhere(membership: ClinicMembershipContext) {
  if (!isTreatingDoctorRole(membership.roleName)) {
    return { organisationId: membership.organisationId };
  }
  const user = await prisma.user.findUnique({
    where: { id: membership.userId },
    select: { email: true },
  });
  return {
    organisationId: membership.organisationId,
    appointments: {
      some: {
        doctor: {
          email: { equals: user?.email ?? "", mode: "insensitive" as const },
        },
      },
    },
  };
}

export async function attachAppointmentToJourney(appointmentId: string) {
  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { doctor: true, payment: true },
  });
  if (!appointment) {
    throw new Error("Appointment not found.");
  }
  if (appointment.journeyId) {
    return appointment.journeyId;
  }

  const openJourney = await prisma.patientJourney.findFirst({
    where: {
      organisationId: appointment.organisationId,
      patientId: appointment.patientId,
      status: "OPEN",
    },
    select: { id: true },
  });

  const journeyId =
    openJourney?.id ??
    (
      await prisma.patientJourney.create({
        data: {
          organisationId: appointment.organisationId,
          patientId: appointment.patientId,
          ...newJourneyTokenFields(),
        },
        select: { id: true },
      })
    ).id;

  await prisma.$transaction([
    prisma.appointment.update({
      where: { id: appointment.id },
      data: { journeyId },
    }),
    prisma.journeyStep.create({
      data: {
        kind: "APPOINTMENT",
        chargeAmount:
          appointment.payment?.amount ?? appointment.doctor.consultationFee,
        journeyId,
        appointmentId: appointment.id,
        doctorId: appointment.doctorId,
        recordedAt: appointment.createdAt,
        remarks: appointment.reason,
      },
    }),
  ]);

  return journeyId;
}

function newJourneyTokenFields() {
  const rawToken = createJourneyToken();
  return {
    tokenHash: hashJourneyToken(rawToken),
    tokenPrefix: rawToken.slice(0, 10),
    tokenCipher: sealJourneyToken(rawToken),
  };
}

export async function findJourneyByToken(rawToken: string) {
  if (!rawToken.startsWith("jy_")) {
    return null;
  }
  return prisma.patientJourney.findUnique({
    where: { tokenHash: hashJourneyToken(rawToken) },
    include: journeyInclude,
  });
}

export const journeyInclude = {
  organisation: { select: { name: true } },
  patient: true,
  appointments: {
    include: { doctor: true, payment: true },
    orderBy: { startsAt: "asc" as const },
  },
  steps: {
    include: { doctor: true, recordedBy: { select: { name: true } } },
    orderBy: { recordedAt: "asc" as const },
  },
};

export function summarizeJourneyBill(
  journey: Awaited<ReturnType<typeof findJourneyByToken>>
) {
  if (!journey) {
    throw new Error("Journey not found.");
  }
  const totalAmount = journey.steps.reduce(
    (sum, step) => sum + step.chargeAmount,
    0
  );
  const initial = journey.appointments.at(0);
  const prepaidAmount =
    initial?.payment?.status === "PAID" ? initial.payment.amount : 0;
  const balanceDue =
    prepaidAmount > 0 ? Math.max(totalAmount - prepaidAmount, 0) : totalAmount;
  return {
    balanceDue,
    prepaid: prepaidAmount > 0,
    prepaidAmount,
    totalAmount,
  };
}

function startsWithMagic(bytes: Uint8Array, magic: readonly number[]) {
  return magic.every((value, index) => bytes[index] === value);
}

export function readJourneyReport(bytes: Uint8Array, filename: string) {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_REPORT_BYTES) {
    throw new Error("Attach a PDF or image up to 4 MB.");
  }
  if (startsWithMagic(bytes, PDF_MAGIC)) {
    return { bytes, filename, mime: "application/pdf" };
  }
  if (startsWithMagic(bytes, PNG_MAGIC)) {
    return { bytes, filename, mime: "image/png" };
  }
  if (startsWithMagic(bytes, JPEG_MAGIC)) {
    return { bytes, filename, mime: "image/jpeg" };
  }
  throw new Error("Reports must be a PDF, PNG, or JPEG file.");
}

async function uploadReportObject({
  bytes,
  journeyId,
  mime,
  filename,
}: {
  bytes: Uint8Array;
  journeyId: string;
  mime: string;
  filename: string;
}) {
  const endpoint = process.env.AWS_ENDPOINT_URL_S3;
  const bucket = process.env.BUCKET_NAME;
  if (!(endpoint && bucket && process.env.AWS_ACCESS_KEY_ID)) {
    return null;
  }
  const key = `clinics/journeys/${journeyId}/${Date.now()}-${filename}`;
  const client = new S3Client({
    region: process.env.AWS_REGION,
    endpoint,
    forcePathStyle: process.env.AWS_S3_FORCE_PATH_STYLE === "true",
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "",
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "",
    },
  });
  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: bytes,
        ContentType: mime,
      })
    );
    return key;
  } catch {
    return null;
  }
}

function parseCharge(value: FormDataEntryValue | null) {
  const amount = Number(value ?? 0);
  if (!Number.isInteger(amount) || amount < 0 || amount > 100_000) {
    throw new Error("Enter a whole-dollar charge.");
  }
  return amount;
}

function requiredText(value: FormDataEntryValue | null, label: string) {
  const text = String(value ?? "").trim();
  if (!text) {
    throw new Error(`${label} is required.`);
  }
  return text;
}

async function requireOpenJourneyStepTarget({
  appointmentId,
  journeyId,
  organisationId,
}: {
  appointmentId: string;
  journeyId: string;
  organisationId: string;
}) {
  const journey = await prisma.patientJourney.findFirst({
    where: { id: journeyId, organisationId, status: "OPEN" },
    select: { id: true },
  });
  if (!journey) {
    throw new Error("This journey is closed.");
  }
  const appointment = await prisma.appointment.findFirst({
    where: { id: appointmentId, journeyId, organisationId },
    select: { id: true, doctorId: true },
  });
  if (!appointment) {
    throw new Error("Choose an appointment on this journey.");
  }
  return appointment;
}

export async function recordJourneyStep({
  formData,
  journeyId,
  membership,
  report,
}: {
  formData: FormData;
  journeyId: string;
  membership: ClinicMembershipContext;
  report?: { bytes: Uint8Array; filename: string } | null;
}) {
  const intent = String(formData.get("intent") || "");
  const appointment = await requireOpenJourneyStepTarget({
    appointmentId: String(formData.get("appointmentId") || ""),
    journeyId,
    organisationId: membership.organisationId,
  });
  const chargeAmount = parseCharge(formData.get("chargeAmount"));
  const base = {
    appointmentId: appointment.id,
    chargeAmount,
    doctorId: appointment.doctorId,
    journeyId,
    recordedById: membership.userId,
  };

  const handlers: Record<string, () => Promise<void>> = {
    diagnosis: () => recordDiagnosisStep(formData, base),
    hospitalization: () =>
      recordTextStep(base, "HOSPITALIZATION", {
        hospitalization: requiredText(
          formData.get("hospitalization"),
          "Hospitalization"
        ),
      }),
    medicine: () => recordMedicineStep(formData, base),
    report: () => recordReportStep(formData, base, report),
    surgery: () =>
      recordTextStep(base, "SURGERY", {
        surgeryRecommendation: requiredText(
          formData.get("surgeryRecommendation"),
          "Surgery recommendation"
        ),
      }),
  };
  const handler = handlers[intent];
  if (!handler) {
    throw new Error("Unknown journey action.");
  }
  await handler();
}

interface JourneyStepBase {
  appointmentId: string;
  chargeAmount: number;
  doctorId: string;
  journeyId: string;
  recordedById: string;
}

async function recordDiagnosisStep(formData: FormData, base: JourneyStepBase) {
  const diagnosis = requiredText(formData.get("diagnosis"), "Diagnosis");
  const remarks = String(formData.get("remarks") || "").trim();
  const testName = String(formData.get("suggestedTest") || "").trim();
  await prisma.journeyStep.create({
    data: {
      ...base,
      kind: "DIAGNOSIS",
      diagnosis,
      remarks: testName
        ? [remarks, `Suggested test: ${testName}`].filter(Boolean).join("\n")
        : remarks || null,
    },
  });
  if (!testName) {
    return;
  }
  await prisma.journeyStep.create({
    data: {
      ...base,
      chargeAmount: parseCharge(formData.get("testCharge")),
      kind: "TEST",
      remarks: remarks || null,
      testName,
    },
  });
}

async function recordReportStep(
  formData: FormData,
  base: JourneyStepBase,
  report?: { bytes: Uint8Array; filename: string } | null
) {
  if (!report) {
    throw new Error("Attach the test report.");
  }
  const checked = readJourneyReport(report.bytes, report.filename);
  const objectKey = await uploadReportObject({
    bytes: checked.bytes,
    filename: checked.filename,
    journeyId: base.journeyId,
    mime: checked.mime,
  });
  await prisma.journeyStep.create({
    data: {
      ...base,
      kind: "REPORT",
      objectKey,
      reportBytes: Buffer.from(checked.bytes),
      reportFilename: checked.filename,
      reportMime: checked.mime,
      testName: String(formData.get("testName") || "").trim() || null,
    },
  });
}

async function recordMedicineStep(formData: FormData, base: JourneyStepBase) {
  const quantity = Number(formData.get("quantity"));
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
    throw new Error("Enter a medicine quantity.");
  }
  await prisma.journeyStep.create({
    data: {
      ...base,
      dosage: requiredText(formData.get("dosage"), "Dosage"),
      kind: "MEDICINE",
      medicineName: requiredText(formData.get("medicineName"), "Medicine"),
      quantity,
    },
  });
}

async function recordTextStep(
  base: JourneyStepBase,
  kind: "HOSPITALIZATION" | "SURGERY",
  fields: { hospitalization?: string; surgeryRecommendation?: string }
) {
  await prisma.journeyStep.create({
    data: { ...base, kind, ...fields },
  });
}

export async function sendJourneyAccessEmail({
  appointmentId,
  origin,
}: {
  appointmentId: string;
  origin: string;
}) {
  const journey = await prisma.patientJourney.findFirst({
    where: { appointments: { some: { id: appointmentId } } },
    select: {
      organisation: { select: { name: true } },
      patient: { select: { email: true, name: true } },
      tokenCipher: true,
    },
  });
  if (!journey?.patient.email) {
    return { emailed: false };
  }
  const fileUrl = `${origin}${journeyPatientPath(journey.tokenCipher)}`;
  const emailResult = await sendEmail({
    react: createElement(JourneyLinkEmail, {
      clinicName: journey.organisation.name,
      fileUrl,
      patientName: journey.patient.name,
    }),
    subject: `${journey.organisation.name} journey file`,
    to: journey.patient.email,
  });
  return { emailed: emailResult.status === "success" };
}

export async function finishJourneyCare({
  journeyId,
  organisationId,
  origin,
}: {
  journeyId: string;
  organisationId: string;
  origin: string;
}) {
  const journey = await prisma.patientJourney.findFirst({
    where: { id: journeyId, organisationId, status: "OPEN" },
    include: journeyInclude,
  });
  if (!journey) {
    throw new Error("This journey is already finished.");
  }
  const bill = summarizeJourneyBill(journey);
  const invoicePdf = await buildJourneyInvoicePdf({
    bill,
    brand: await loadClinicBrand(organisationId),
    journey,
  });
  const rawToken = openJourneyToken(journey.tokenCipher);
  const payUrl = `${origin}/journeys/${rawToken}/pay`;
  const fileUrl = `${origin}/journeys/${rawToken}`;
  const billStatus = bill.balanceDue === 0 ? "SETTLED" : "PENDING";

  await prisma.patientJourney.update({
    where: { id: journey.id },
    data: {
      balanceDue: bill.balanceDue,
      billStatus,
      finishedAt: new Date(),
      invoicePdf: Buffer.from(invoicePdf),
      prepaidAmount: bill.prepaidAmount,
      status: "FINISHED",
      totalAmount: bill.totalAmount,
    },
  });

  if (!journey.patient.email) {
    return { emailed: false, payUrl };
  }

  const emailResult = await sendEmail({
    attachments: [
      {
        contentBase64: Buffer.from(invoicePdf).toString("base64"),
        contentType: "application/pdf",
        filename: `invoice-${journey.id}.pdf`,
      },
    ],
    react: createElement(JourneyBillEmail, {
      balanceLabel: formatFee(bill.balanceDue),
      clinicName: journey.organisation.name,
      fileUrl,
      patientName: journey.patient.name,
      payUrl,
      prepaidLabel: bill.prepaid ? formatFee(bill.prepaidAmount) : null,
    }),
    subject: `${journey.organisation.name} invoice`,
    to: journey.patient.email,
  });

  if (emailResult.status === "success") {
    await prisma.patientJourney.update({
      where: { id: journey.id },
      data: { emailSentAt: new Date() },
    });
  }

  return { emailed: emailResult.status === "success", payUrl };
}

export async function markJourneyBillPaid({
  journeyId,
  providerId,
}: {
  journeyId: string;
  providerId: string;
}) {
  const journey = await prisma.patientJourney.findUnique({
    where: { id: journeyId },
    select: { id: true, billStatus: true, balanceDue: true },
  });
  if (!journey || journey.billStatus === "PAID" || journey.balanceDue <= 0) {
    return;
  }
  await prisma.patientJourney.update({
    where: { id: journey.id },
    data: {
      billPaidAt: new Date(),
      billProviderId: providerId,
      billStatus: "PAID",
    },
  });
}
