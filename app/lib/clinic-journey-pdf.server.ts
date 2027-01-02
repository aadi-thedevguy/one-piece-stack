import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { formatFee } from "~/lib/clinic";

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 54;

interface InvoiceJourney {
  appointments: Array<{
    doctor: { name: string };
    startsAt: Date;
  }>;
  patient: { name: string };
  steps: Array<{
    chargeAmount: number;
    diagnosis: string | null;
    doctor: { name: string } | null;
    dosage: string | null;
    hospitalization: string | null;
    kind: string;
    medicineName: string | null;
    quantity: number | null;
    recordedAt: Date;
    remarks: string | null;
    surgeryRecommendation: string | null;
    testName: string | null;
  }>;
}

function stepLabel(step: InvoiceJourney["steps"][number]) {
  if (step.kind === "APPOINTMENT") {
    return "Appointment";
  }
  if (step.kind === "DIAGNOSIS") {
    return `Diagnosis: ${step.diagnosis ?? ""}`;
  }
  if (step.kind === "TEST") {
    return `Suggested test: ${step.testName ?? ""}`;
  }
  if (step.kind === "REPORT") {
    return `Report: ${step.testName ?? "Test result"}`;
  }
  if (step.kind === "MEDICINE") {
    return `Medicine: ${step.medicineName ?? ""} ${step.dosage ?? ""} x${step.quantity ?? ""}`;
  }
  if (step.kind === "SURGERY") {
    return `Surgery: ${step.surgeryRecommendation ?? ""}`;
  }
  if (step.kind === "HOSPITALIZATION") {
    return `Hospitalization: ${step.hospitalization ?? ""}`;
  }
  return step.kind;
}

export async function buildJourneyInvoicePdf({
  bill,
  clinicName,
  journey,
}: {
  bill: {
    balanceDue: number;
    prepaid: boolean;
    prepaidAmount: number;
    totalAmount: number;
  };
  clinicName: string;
  journey: InvoiceJourney;
}) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN;

  const write = (text: string, size = 11, useBold = false) => {
    if (y < MARGIN + 24) {
      page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = PAGE_HEIGHT - MARGIN;
    }
    page.drawText(text.slice(0, 90), {
      color: rgb(0.1, 0.15, 0.14),
      font: useBold ? bold : font,
      size,
      x: MARGIN,
      y,
    });
    y -= size + 8;
  };

  write(clinicName, 18, true);
  write("Patient journey invoice", 14, true);
  write(`Patient: ${journey.patient.name}`);
  write(`Appointments: ${journey.appointments.length}`);
  y -= 8;
  write("Charges", 13, true);

  for (const step of journey.steps) {
    const when = step.recordedAt.toISOString().slice(0, 16).replace("T", " ");
    const doctor = step.doctor?.name ?? "Clinic";
    write(
      `${when}  ${doctor}  ${stepLabel(step)}  ${formatFee(step.chargeAmount)}`
    );
  }

  y -= 8;
  write(`Total charges: ${formatFee(bill.totalAmount)}`, 12, true);
  if (bill.prepaid) {
    write(`Prepaid amount: ${formatFee(bill.prepaidAmount)}`, 12, true);
    write(`Balance due: ${formatFee(bill.balanceDue)}`, 13, true);
  } else {
    write("Prepaid amount: $0.00");
    write(`Amount due: ${formatFee(bill.totalAmount)}`, 13, true);
  }

  return pdf.save();
}

export function journeyFileResponse(
  bytes: Uint8Array,
  fileName: string,
  contentType: string
) {
  return new Response(Buffer.from(bytes), {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Content-Type": contentType,
    },
  });
}
