import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { formatDateOnly } from "~/lib/clinic";

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 54;
const LINE_HEIGHT = 16;
const BODY_SIZE = 11;

function wrapText(text: string, maxChars: number) {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    const words = paragraph.split(" ").filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (next.length > maxChars) {
        if (current) {
          lines.push(current);
        }
        current = word;
      } else {
        current = next;
      }
    }
    if (current) {
      lines.push(current);
    }
  }
  return lines;
}

export async function buildSignedWaiverPdf({
  body,
  clinicName,
  patientAge,
  patientName,
  signaturePng,
  signedAt,
  title,
}: {
  body: string;
  clinicName: string;
  patientAge: number;
  patientName: string;
  signaturePng: Uint8Array;
  signedAt: Date;
  title: string;
}) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const signature = await pdf.embedPng(signaturePng);

  let y = PAGE_HEIGHT - MARGIN;
  page.drawText(clinicName, {
    x: MARGIN,
    y,
    size: 12,
    font,
    color: rgb(0.2, 0.35, 0.3),
  });
  y -= 28;
  page.drawText(title, {
    x: MARGIN,
    y,
    size: 18,
    font: bold,
    color: rgb(0.1, 0.15, 0.12),
  });
  y -= 28;

  const details = [
    `Patient name: ${patientName}`,
    `Age: ${patientAge}`,
    `Signing date: ${formatDateOnly(signedAt)}`,
  ];
  for (const line of details) {
    page.drawText(line, {
      x: MARGIN,
      y,
      size: 12,
      font,
      color: rgb(0.15, 0.15, 0.15),
    });
    y -= LINE_HEIGHT + 4;
  }

  y -= 8;
  for (const line of wrapText(body, 88)) {
    page.drawText(line, {
      x: MARGIN,
      y,
      size: BODY_SIZE,
      font,
      color: rgb(0.15, 0.15, 0.15),
    });
    y -= LINE_HEIGHT;
  }

  y -= 24;
  page.drawText("Patient signature", {
    x: MARGIN,
    y,
    size: 12,
    font: bold,
  });
  y -= 12;
  const signatureWidth = 220;
  const signatureHeight = (signature.height / signature.width) * signatureWidth;
  page.drawImage(signature, {
    x: MARGIN,
    y: y - signatureHeight,
    width: signatureWidth,
    height: signatureHeight,
  });

  return pdf.save();
}

export function waiverPdfResponse(bytes: Uint8Array, fileName: string) {
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
