import type { ClinicBrand } from "~/lib/clinic-brand.server";
import {
  type ClinicPdf,
  createClinicPdf,
  drawAmountInWords,
  drawCenteredTitle,
  drawDashedRule,
  drawInfoBox,
  drawPdfTableHeader,
  drawPdfTableRow,
  drawPdfText,
  drawSectionHeading,
  drawTotalsBlock,
  formatPdfDate,
  formatPdfMoney,
  PDF_MARGIN,
  PDF_PAGE_WIDTH,
  wrapPdfText,
} from "~/lib/clinic-pdf.server";

interface InvoiceJourney {
  appointments: Array<{
    doctor: { name: string };
    startsAt: Date;
  }>;
  id: string;
  patient: {
    dateOfBirth?: Date | null;
    email?: string | null;
    id: string;
    name: string;
    phone?: string | null;
  };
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

const BILL_COLUMNS = [
  { label: "Sr.", x: PDF_MARGIN + 4 },
  { label: "Service Name", x: 78 },
  { label: "Amount", right: PDF_PAGE_WIDTH - PDF_MARGIN - 4, x: 0 },
];

const MEDICINE_COLUMNS = [
  { label: "Sr.", x: PDF_MARGIN + 4 },
  { label: "Medicine", x: 68 },
  { label: "Dosage", x: 220 },
  { label: "Qty", x: 390 },
  { label: "Amount", right: PDF_PAGE_WIDTH - PDF_MARGIN - 4, x: 0 },
];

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
    return `Medicine: ${step.medicineName ?? ""}`;
  }
  if (step.kind === "SURGERY") {
    return `Surgery: ${step.surgeryRecommendation ?? ""}`;
  }
  if (step.kind === "HOSPITALIZATION") {
    return `Hospitalization: ${step.hospitalization ?? ""}`;
  }
  return step.kind;
}

function billDate(journey: InvoiceJourney) {
  const latest =
    journey.steps.at(-1)?.recordedAt ?? journey.appointments[0]?.startsAt;
  return formatPdfDate(latest);
}

function patientLines(journey: InvoiceJourney) {
  return [
    journey.patient.name,
    journey.patient.phone
      ? `Contact: ${journey.patient.phone}`
      : "Contact: Not recorded",
    journey.patient.email ? `Email: ${journey.patient.email}` : "",
    journey.patient.dateOfBirth
      ? `Date of birth: ${formatPdfDate(journey.patient.dateOfBirth)}`
      : "",
    `Patient ID: ${journey.patient.id.slice(-8).toUpperCase()}`,
  ].filter(Boolean);
}

function billNumber(journey: InvoiceJourney) {
  return journey.id.slice(-8).toUpperCase();
}

function medicineSteps(journey: InvoiceJourney) {
  return journey.steps.filter((step) => step.kind === "MEDICINE");
}

function drawMedicineTable(doc: ClinicPdf, medicines: InvoiceJourney["steps"]) {
  drawSectionHeading(doc, "DISPENSED MEDICINES");
  drawPdfTableHeader(doc, MEDICINE_COLUMNS);
  if (medicines.length === 0) {
    drawPdfText(doc, "No medicines were recorded on this journey.");
    return;
  }
  for (const [index, step] of medicines.entries()) {
    drawPdfTableRow(doc, [
      { text: String(index + 1), x: PDF_MARGIN + 4, maxChars: 4 },
      { maxChars: 22, text: step.medicineName ?? "Medicine", x: 68 },
      { maxChars: 24, text: step.dosage ?? "-", x: 220 },
      { maxChars: 6, text: String(step.quantity ?? 0), x: 390 },
      {
        maxChars: 12,
        right: PDF_PAGE_WIDTH - PDF_MARGIN - 4,
        text: formatPdfMoney(step.chargeAmount),
        x: 0,
      },
    ]);
  }
}

function drawMedicineRecords(
  doc: ClinicPdf,
  medicines: InvoiceJourney["steps"]
) {
  for (const [index, step] of medicines.entries()) {
    drawInfoBox(
      doc,
      `MEDICINE ${index + 1}`,
      [
        step.medicineName ?? "Medicine",
        `Dosage: ${step.dosage ?? "-"}`,
        `Quantity: ${step.quantity ?? 0}`,
        `Charge: ${formatPdfMoney(step.chargeAmount)}`,
      ],
      "DISPENSE DETAILS",
      [
        `Date: ${formatPdfDate(step.recordedAt)}`,
        `Doctor: ${step.doctor?.name ?? "Clinic"}`,
        step.remarks ? `Remarks: ${step.remarks}` : "Remarks: None recorded",
        "Status: Dispensed",
      ]
    );
  }
}

function drawWrappedPdfText(doc: ClinicPdf, text: string) {
  for (const line of wrapPdfText(text, 88)) {
    drawPdfText(doc, line, { size: 10 });
  }
}

function drawMedicineDirections(
  doc: ClinicPdf,
  medicines: InvoiceJourney["steps"],
  diagnosisRemarks: string | null
) {
  drawSectionHeading(doc, "DIRECTIONS");
  if (medicines.length === 0) {
    drawPdfText(doc, "No dosage directions were recorded.", { size: 10 });
  }
  for (const step of medicines) {
    drawPdfText(
      doc,
      `${step.medicineName ?? "Medicine"}: ${step.dosage ?? "Use as directed"}.`,
      { size: 10 }
    );
    drawPdfText(
      doc,
      `Dispense quantity ${step.quantity ?? 0}. Charge ${formatPdfMoney(step.chargeAmount)}.`,
      { size: 10 }
    );
    if (step.remarks) {
      drawWrappedPdfText(doc, `Remarks: ${step.remarks}`);
    }
  }
  if (diagnosisRemarks) {
    drawWrappedPdfText(doc, `Care notes: ${diagnosisRemarks}`);
  }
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
  const paid = bill.prepaid ? bill.prepaidAmount : 0;
  const balance = bill.prepaid ? bill.balanceDue : bill.totalAmount;
  drawCenteredTitle(doc, "MEDICAL BILL");
  drawInfoBox(doc, "PATIENT DETAILS", patientLines(journey), "BILL DETAILS", [
    `Bill No.: ${billNumber(journey)}`,
    `Bill date: ${billDate(journey)}`,
    `Doctor: ${journey.appointments[0]?.doctor.name ?? "Clinic"}`,
    `Payment: ${bill.prepaid ? "Prepaid visit" : "Pay at clinic"}`,
    `Items: ${journey.steps.length}`,
  ]);
  drawSectionHeading(doc, "DETAILS");
  drawPdfTableHeader(doc, BILL_COLUMNS);

  for (const [index, step] of journey.steps.entries()) {
    drawPdfTableRow(doc, [
      { text: String(index + 1), x: PDF_MARGIN + 4, maxChars: 4 },
      { maxChars: 58, text: stepLabel(step), x: 78 },
      {
        maxChars: 12,
        right: PDF_PAGE_WIDTH - PDF_MARGIN - 4,
        text: formatPdfMoney(step.chargeAmount),
        x: 0,
      },
    ]);
  }

  doc.y -= 4;
  drawDashedRule(doc);
  drawTotalsBlock(doc, [
    { label: "Total Bill Amount", value: formatPdfMoney(bill.totalAmount) },
    { label: "Discount", value: formatPdfMoney(0) },
    { label: "Amount Paid", value: formatPdfMoney(paid) },
    { bold: true, label: "Balance", value: formatPdfMoney(balance) },
  ]);
  doc.y -= 8;
  drawAmountInWords(doc, bill.totalAmount);
  doc.y -= 6;
  drawDashedRule(doc);
  drawPdfText(
    doc,
    `Payment Mode: ${bill.prepaid ? "Prepaid" : "Pay at clinic"}`,
    {
      size: 9,
    }
  );
  drawPdfText(doc, "Notes: This is a computer-generated bill.", { size: 9 });
  drawPdfText(doc, "This statement requires no signature.", { size: 9 });
  return doc.pdf.save();
}

export async function buildMedicineInvoicePdf({
  brand,
  journey,
}: {
  brand: ClinicBrand;
  journey: InvoiceJourney;
}) {
  const medicines = medicineSteps(journey);
  const diagnosis = journey.steps.find((step) => step.kind === "DIAGNOSIS");
  const doc = await createClinicPdf(brand);
  const total = medicines.reduce((sum, step) => sum + step.chargeAmount, 0);
  drawCenteredTitle(doc, "MEDICINE INVOICE");
  drawInfoBox(
    doc,
    "PATIENT DETAILS",
    patientLines(journey),
    "INVOICE DETAILS",
    [
      `Invoice No.: ${billNumber(journey)}`,
      `Invoice date: ${billDate(journey)}`,
      `Doctor: ${journey.appointments[0]?.doctor.name ?? "Clinic"}`,
      `Medicines: ${medicines.length}`,
      diagnosis?.diagnosis
        ? `Diagnosis: ${diagnosis.diagnosis}`
        : `Clinic: ${brand.name}`,
    ]
  );
  drawMedicineTable(doc, medicines);
  drawMedicineRecords(doc, medicines);
  drawMedicineDirections(doc, medicines, diagnosis?.remarks ?? null);
  drawDashedRule(doc);
  drawTotalsBlock(doc, [
    { label: "Items dispensed", value: String(medicines.length) },
    { bold: true, label: "Medicine Total", value: formatPdfMoney(total) },
  ]);
  doc.y -= 8;
  drawAmountInWords(doc, total);
  doc.y -= 6;
  drawDashedRule(doc);
  drawPdfText(
    doc,
    "Notes: This invoice lists each dispensed medicine with dosage, quantity, and charge.",
    { size: 9 }
  );
  drawPdfText(doc, "Take medicines only as directed by the clinic.", {
    size: 9,
  });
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
