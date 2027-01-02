import { rgb } from "pdf-lib";
import { formatDateOnly } from "~/lib/clinic";
import type { ClinicBrand } from "~/lib/clinic-brand.server";
import {
  createClinicPdf,
  drawCenteredTitle,
  drawDashedRule,
  drawInfoBox,
  drawPdfText,
  drawSectionHeading,
  ensurePdfSpace,
  formatPdfDate,
  PDF_MARGIN,
  PDF_PAGE_WIDTH,
  wrapPdfText,
} from "~/lib/clinic-pdf.server";

export async function buildSignedWaiverPdf({
  body,
  brand,
  dateOfBirth,
  patientAge,
  patientName,
  signaturePng,
  signedAt,
  title,
}: {
  body: string;
  brand: ClinicBrand;
  dateOfBirth?: Date | null;
  patientAge: number;
  patientName: string;
  signaturePng: Uint8Array;
  signedAt: Date;
  title: string;
}) {
  const doc = await createClinicPdf(brand);
  const signature = await doc.pdf.embedPng(signaturePng);
  const signedOn = formatDateOnly(signedAt);
  drawCenteredTitle(doc, title.toUpperCase());
  drawInfoBox(
    doc,
    "PATIENT DETAILS",
    [
      patientName,
      `Age: ${patientAge}`,
      dateOfBirth ? `Date of birth: ${formatPdfDate(dateOfBirth)}` : "",
      `Clinic: ${brand.name}`,
    ].filter(Boolean),
    "SIGNING DETAILS",
    [
      `Signing date: ${signedOn}`,
      `Clinic: ${brand.name}`,
      brand.address,
      brand.phone ? `Tel: ${brand.phone}` : "",
      brand.email,
      brand.website,
    ].filter(Boolean)
  );
  drawSectionHeading(doc, "CONSENT");
  for (const line of wrapPdfText(body, 88)) {
    drawPdfText(doc, line, { size: 11 });
  }
  doc.y -= 8;
  drawSectionHeading(doc, "DECLARATION");
  drawPdfText(doc, `Patient name: ${patientName}`, { bold: true, size: 11 });
  drawPdfText(doc, `Age: ${patientAge}`, { size: 11 });
  drawPdfText(doc, `Signing date: ${signedOn}`, { size: 11 });
  drawPdfText(
    doc,
    "I confirm that the details above are mine and that I signed this consent.",
    { size: 10 }
  );
  doc.y -= 8;
  drawDashedRule(doc);
  drawPdfText(doc, "Patient signature", { bold: true, size: 11 });
  const signatureWidth = 240;
  const signatureHeight = (signature.height / signature.width) * signatureWidth;
  const boxHeight = Math.max(signatureHeight + 28, 110);
  ensurePdfSpace(doc, boxHeight + 48);
  const boxBottom = doc.y - boxHeight;
  doc.page.drawRectangle({
    borderColor: rgb(0.12, 0.12, 0.12),
    borderWidth: 1.1,
    height: boxHeight,
    width: PDF_PAGE_WIDTH - PDF_MARGIN * 2,
    x: PDF_MARGIN,
    y: boxBottom,
  });
  doc.page.drawImage(signature, {
    height: signatureHeight,
    width: signatureWidth,
    x: PDF_MARGIN + 16,
    y: boxBottom + 14,
  });
  doc.y = boxBottom - 16;
  drawPdfText(doc, `Signed by: ${patientName}`, { size: 10 });
  drawPdfText(doc, `Age: ${patientAge}    Signing date: ${signedOn}`, {
    size: 10,
  });
  return doc.pdf.save();
}

export function waiverPdfResponse(bytes: Uint8Array, fileName: string) {
  return new Response(Buffer.from(bytes), {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Content-Type": "application/pdf",
    },
  });
}
