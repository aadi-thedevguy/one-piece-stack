import { formatFee } from "~/lib/clinic";
import type { ClinicBrand } from "~/lib/clinic-brand.server";
import {
  createClinicPdf,
  drawPdfRule,
  drawPdfTableHeader,
  drawPdfTableRow,
  drawPdfText,
} from "~/lib/clinic-pdf.server";

interface InvoiceJourney {
  appointments: Array<{
    doctor: { name: string };
    startsAt: Date;
  }>;
  patient: { email?: string | null; name: string; phone?: string | null };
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

interface InvoiceBill {
  balanceDue: number;
  prepaid: boolean;
  prepaidAmount: number;
  totalAmount: number;
}

function stepLabel(step: InvoiceJourney["steps"][number]) {
  if (step.kind === "APPOINTMENT") {
    return "Consultation";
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
  brand,
  journey,
}: {
  bill: InvoiceBill;
  brand: ClinicBrand;
  journey: InvoiceJourney;
}) {
  const doc = await createClinicPdf(brand);
  drawPdfText(doc, "MEDICAL BILL", { bold: true, size: 16 });
  drawPdfRule(doc);
  drawPdfText(doc, "PATIENT DETAILS", { bold: true, size: 11 });
  drawPdfText(doc, journey.patient.name, { bold: true, size: 12 });
  if (journey.patient.phone) {
    drawPdfText(doc, `Contact: ${journey.patient.phone}`);
  }
  if (journey.patient.email) {
    drawPdfText(doc, `Email: ${journey.patient.email}`);
  }
  drawPdfText(doc, `Appointments: ${journey.appointments.length}`);
  doc.y -= 6;
  drawPdfText(doc, "DETAILS", { bold: true, size: 12 });
  drawPdfRule(doc);
  drawPdfTableHeader(doc);

  for (const [index, step] of journey.steps.entries()) {
    const when = step.recordedAt.toISOString().slice(0, 10);
    const doctor = step.doctor?.name ?? "Clinic";
    drawPdfTableRow(
      doc,
      index + 1,
      `${stepLabel(step)}  ${when}  ${doctor}`,
      formatFee(step.chargeAmount)
    );
  }

  doc.y -= 8;
  drawPdfRule(doc);
  drawPdfText(doc, `Total bill amount: ${formatFee(bill.totalAmount)}`, {
    bold: true,
    size: 11,
    x: 320,
  });
  if (bill.prepaid) {
    drawPdfText(doc, `Amount paid: ${formatFee(bill.prepaidAmount)}`, {
      size: 11,
      x: 320,
    });
    drawPdfText(doc, `Balance: ${formatFee(bill.balanceDue)}`, {
      bold: true,
      size: 12,
      x: 320,
    });
  } else {
    drawPdfText(doc, "Amount paid: $0.00", { size: 11, x: 320 });
    drawPdfText(doc, `Balance: ${formatFee(bill.totalAmount)}`, {
      bold: true,
      size: 12,
      x: 320,
    });
  }
  drawPdfText(
    doc,
    "This is a computer-generated bill and requires no signature.",
    { size: 9 }
  );
  return doc.pdf.save();
}

export async function buildMedicineInvoicePdf({
  brand,
  journey,
}: {
  brand: ClinicBrand;
  journey: InvoiceJourney;
}) {
  const medicines = journey.steps.filter((step) => step.kind === "MEDICINE");
  const doc = await createClinicPdf(brand);
  drawPdfText(doc, "MEDICINE INVOICE", { bold: true, size: 16 });
  drawPdfRule(doc);
  drawPdfText(doc, "PATIENT DETAILS", { bold: true, size: 11 });
  drawPdfText(doc, journey.patient.name, { bold: true, size: 12 });
  if (journey.patient.phone) {
    drawPdfText(doc, `Contact: ${journey.patient.phone}`);
  }
  doc.y -= 6;
  drawPdfText(doc, "DETAILS", { bold: true, size: 12 });
  drawPdfRule(doc);
  drawPdfTableHeader(doc);

  if (medicines.length === 0) {
    drawPdfText(doc, "No medicines were recorded on this journey.");
  }

  let total = 0;
  for (const [index, step] of medicines.entries()) {
    total += step.chargeAmount;
    const when = step.recordedAt.toISOString().slice(0, 10);
    drawPdfTableRow(
      doc,
      index + 1,
      `${step.medicineName ?? "Medicine"} ${step.dosage ?? ""} x${step.quantity ?? 0}  ${when}`,
      formatFee(step.chargeAmount)
    );
  }

  doc.y -= 8;
  drawPdfRule(doc);
  drawPdfText(doc, `Medicine total: ${formatFee(total)}`, {
    bold: true,
    size: 12,
    x: 320,
  });
  drawPdfText(
    doc,
    "This medicine invoice lists dispensed items and charges only.",
    { size: 9 }
  );
  return doc.pdf.save();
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
