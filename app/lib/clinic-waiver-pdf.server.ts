import { formatDateOnly } from "~/lib/clinic";
import type { ClinicBrand } from "~/lib/clinic-brand.server";
import {
  createClinicPdf,
  drawPdfRule,
  drawPdfText,
  ensurePdfSpace,
  wrapPdfText,
} from "~/lib/clinic-pdf.server";

export async function buildSignedWaiverPdf({
  body,
  brand,
  patientAge,
  patientName,
  signaturePng,
  signedAt,
  title,
}: {
  body: string;
  brand: ClinicBrand;
  patientAge: number;
  patientName: string;
  signaturePng: Uint8Array;
  signedAt: Date;
  title: string;
}) {
  const doc = await createClinicPdf(brand);
  const signature = await doc.pdf.embedPng(signaturePng);
  drawPdfText(doc, title, { bold: true, size: 16 });
  drawPdfRule(doc);
  drawPdfText(doc, "PATIENT DETAILS", { bold: true, size: 11 });
  drawPdfText(doc, `Patient name: ${patientName}`, { bold: true });
  drawPdfText(doc, `Age: ${patientAge}`);
  drawPdfText(doc, `Signing date: ${formatDateOnly(signedAt)}`);
  doc.y -= 6;
  drawPdfText(doc, "CONSENT", { bold: true, size: 11 });
  drawPdfRule(doc);
  for (const line of wrapPdfText(body, 88)) {
    drawPdfText(doc, line, { size: 11 });
  }
  doc.y -= 16;
  drawPdfText(doc, "Patient signature", { bold: true, size: 11 });
  const signatureWidth = 220;
  const signatureHeight = (signature.height / signature.width) * signatureWidth;
  ensurePdfSpace(doc, signatureHeight + 8);
  doc.page.drawImage(signature, {
    height: signatureHeight,
    width: signatureWidth,
    x: 42,
    y: doc.y - signatureHeight,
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
