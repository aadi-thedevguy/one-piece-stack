import { createHash, randomBytes } from "node:crypto";
import { ageFromDateOfBirth } from "~/lib/clinic";
import { parseCsvDateOfBirth } from "~/lib/clinic-csv";
import { prisma } from "~/lib/db.server";

export const DEFAULT_WAIVER_TITLE = "Consent to examination and treatment";
export const DEFAULT_WAIVER_BODY =
  "I confirm that I am the patient named on this waiver, or the parent or guardian signing for that patient. I consent to examination and treatment by the clinic team. The clinician has explained the visit, and I have had a chance to ask questions. I understand I can withdraw consent before treatment starts.";

const TOKEN_BYTES = 32;
const WAIVER_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_SIGNATURE_BYTES = 200_000;
const PNG_DATA_URL_PREFIX = "data:image/png;base64,";
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47] as const;

export function hashWaiverToken(rawToken: string) {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

function createWaiverToken() {
  return `wv_${randomBytes(TOKEN_BYTES).toString("base64url")}`;
}

export function decodeSignaturePng(dataUrl: string) {
  if (!dataUrl.startsWith(PNG_DATA_URL_PREFIX)) {
    throw new Error("Draw a signature before submitting.");
  }
  const bytes = Buffer.from(
    dataUrl.slice(PNG_DATA_URL_PREFIX.length),
    "base64"
  );
  if (bytes.length === 0 || bytes.length > MAX_SIGNATURE_BYTES) {
    throw new Error("The signature image is missing or too large.");
  }
  for (const [index, value] of PNG_MAGIC.entries()) {
    if (bytes[index] !== value) {
      throw new Error("The signature must be a PNG image.");
    }
  }
  return bytes;
}

export async function ensureWaiverTemplate(organisationId: string) {
  return prisma.waiverTemplate.upsert({
    where: { organisationId },
    update: {},
    create: {
      organisationId,
      title: DEFAULT_WAIVER_TITLE,
      body: DEFAULT_WAIVER_BODY,
    },
  });
}

export async function updateWaiverTemplate({
  body,
  organisationId,
  title,
}: {
  body: string;
  organisationId: string;
  title: string;
}) {
  const trimmedTitle = title.trim();
  const trimmedBody = body.trim();
  if (!(trimmedTitle && trimmedBody)) {
    throw new Error("Waiver title and text are required.");
  }
  await ensureWaiverTemplate(organisationId);
  return prisma.waiverTemplate.update({
    where: { organisationId },
    data: { title: trimmedTitle, body: trimmedBody },
  });
}

export async function sendWaiverRequest({
  appointmentId,
  body,
  organisationId,
  patientId,
  sentById,
  title,
}: {
  appointmentId?: string;
  body: string;
  organisationId: string;
  patientId: string;
  sentById: string;
  title: string;
}) {
  const trimmedTitle = title.trim();
  const trimmedBody = body.trim();
  if (!(trimmedTitle && trimmedBody)) {
    throw new Error("Waiver title and text are required.");
  }

  const patient = await prisma.patient.findFirst({
    where: { id: patientId, organisationId },
  });
  if (!patient) {
    throw new Error("Choose a patient from this clinic.");
  }

  if (appointmentId) {
    const appointment = await prisma.appointment.findFirst({
      where: { id: appointmentId, organisationId, patientId: patient.id },
      select: { id: true },
    });
    if (!appointment) {
      throw new Error("That appointment does not belong to this patient.");
    }
  }

  const rawToken = createWaiverToken();
  const waiver = await prisma.waiverRequest.create({
    data: {
      organisationId,
      patientId: patient.id,
      appointmentId: appointmentId || null,
      sentById,
      title: trimmedTitle,
      body: trimmedBody,
      status: "SENT",
      tokenHash: hashWaiverToken(rawToken),
      tokenPrefix: rawToken.slice(0, 8),
      expiresAt: new Date(Date.now() + WAIVER_TTL_MS),
      patientName: patient.name,
      dateOfBirth: patient.dateOfBirth,
      patientAge: patient.dateOfBirth
        ? ageFromDateOfBirth(patient.dateOfBirth)
        : null,
    },
    include: { patient: true },
  });

  return { rawToken, waiver };
}

export async function getWaiverByToken(rawToken: string) {
  if (!rawToken.startsWith("wv_") || rawToken.length < 20) {
    return null;
  }
  return prisma.waiverRequest.findUnique({
    where: { tokenHash: hashWaiverToken(rawToken) },
    include: {
      organisation: { select: { name: true } },
      patient: { select: { name: true, dateOfBirth: true } },
    },
  });
}

export async function signWaiverRequest({
  dateOfBirthValue,
  rawToken,
  signatureDataUrl,
}: {
  dateOfBirthValue?: string;
  rawToken: string;
  signatureDataUrl: string;
}) {
  const waiver = await getWaiverByToken(rawToken);
  if (!waiver) {
    throw new Error("This waiver link is invalid.");
  }
  if (waiver.status === "SIGNED") {
    throw new Error("This waiver is already signed.");
  }
  if (waiver.expiresAt.getTime() < Date.now()) {
    throw new Error("This waiver link has expired.");
  }

  const signaturePng = decodeSignaturePng(signatureDataUrl);
  const dateOfBirth =
    waiver.patient.dateOfBirth ??
    (dateOfBirthValue ? parseCsvDateOfBirth(dateOfBirthValue, 1) : null);
  if (!dateOfBirth) {
    throw new Error("Enter the patient's date of birth before signing.");
  }

  const patientAge = ageFromDateOfBirth(dateOfBirth);
  if (patientAge < 0 || patientAge > 130) {
    throw new Error("Enter a valid date of birth.");
  }

  if (!waiver.patient.dateOfBirth) {
    await prisma.patient.update({
      where: { id: waiver.patientId },
      data: { dateOfBirth },
    });
  }

  return prisma.waiverRequest.update({
    where: { id: waiver.id },
    data: {
      status: "SIGNED",
      signedAt: new Date(),
      signaturePng,
      dateOfBirth,
      patientAge,
      patientName: waiver.patient.name,
    },
  });
}
