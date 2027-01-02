import {
  PDFDocument,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  rgb,
  StandardFonts,
} from "pdf-lib";
import type { ClinicBrand } from "~/lib/clinic-brand.server";

export const PDF_PAGE_WIDTH = 612;
export const PDF_PAGE_HEIGHT = 792;
const MARGIN = 42;
const HEADER_BOTTOM = 656;
const FOOTER_TOP = 78;
const INK = rgb(0.12, 0.16, 0.15);
const TEAL = rgb(0.06, 0.42, 0.36);

export interface ClinicPdf {
  bold: PDFFont;
  brand: ClinicBrand;
  font: PDFFont;
  logo: PDFImage | null;
  page: PDFPage;
  pdf: PDFDocument;
  y: number;
}

export async function createClinicPdf(brand: ClinicBrand) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await embedLogo(pdf, brand);
  const page = pdf.addPage([PDF_PAGE_WIDTH, PDF_PAGE_HEIGHT]);
  const doc: ClinicPdf = {
    bold,
    brand,
    font,
    logo,
    page,
    pdf,
    y: HEADER_BOTTOM,
  };
  drawChrome(doc);
  return doc;
}

export function ensurePdfSpace(doc: ClinicPdf, needed: number) {
  if (doc.y - needed >= FOOTER_TOP + 12) {
    return;
  }
  doc.page = doc.pdf.addPage([PDF_PAGE_WIDTH, PDF_PAGE_HEIGHT]);
  doc.y = HEADER_BOTTOM;
  drawChrome(doc);
}

export function drawPdfText(
  doc: ClinicPdf,
  text: string,
  options?: { bold?: boolean; size?: number; x?: number }
) {
  const size = options?.size ?? 10;
  ensurePdfSpace(doc, size + 6);
  doc.page.drawText(safePdfText(text, 96), {
    color: INK,
    font: options?.bold ? doc.bold : doc.font,
    size,
    x: options?.x ?? MARGIN,
    y: doc.y,
  });
  doc.y -= size + 6;
}

export function drawPdfRule(doc: ClinicPdf) {
  ensurePdfSpace(doc, 12);
  doc.page.drawLine({
    color: TEAL,
    end: { x: PDF_PAGE_WIDTH - MARGIN, y: doc.y },
    start: { x: MARGIN, y: doc.y },
    thickness: 1,
  });
  doc.y -= 14;
}

export function drawPdfTableHeader(doc: ClinicPdf) {
  ensurePdfSpace(doc, 18);
  doc.page.drawText("Sr.", {
    color: INK,
    font: doc.bold,
    size: 9,
    x: MARGIN,
    y: doc.y,
  });
  doc.page.drawText("Service Name", {
    color: INK,
    font: doc.bold,
    size: 9,
    x: 78,
    y: doc.y,
  });
  doc.page.drawText("Amount", {
    color: INK,
    font: doc.bold,
    size: 9,
    x: 490,
    y: doc.y,
  });
  doc.y -= 16;
}

export function drawPdfTableRow(
  doc: ClinicPdf,
  index: number,
  label: string,
  amount: string
) {
  const lines = wrapPdfText(label, 52);
  ensurePdfSpace(doc, lines.length * 14 + 8);
  doc.page.drawText(String(index), {
    color: INK,
    font: doc.font,
    size: 9,
    x: MARGIN,
    y: doc.y,
  });
  let first = true;
  for (const line of lines) {
    doc.page.drawText(safePdfText(line, 52), {
      color: INK,
      font: doc.font,
      size: 9,
      x: 78,
      y: doc.y,
    });
    if (first) {
      doc.page.drawText(safePdfText(amount, 16), {
        color: INK,
        font: doc.font,
        size: 9,
        x: 490,
        y: doc.y,
      });
      first = false;
    }
    doc.y -= 14;
  }
  doc.y -= 4;
}

export function wrapPdfText(text: string, maxChars: number) {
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
      if (next.length > maxChars && current) {
        lines.push(current);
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

export function safePdfText(text: string, maxLength = 110) {
  return text.replace(/[^\x20-\x7E]/g, " ").slice(0, maxLength);
}

async function embedLogo(pdf: PDFDocument, brand: ClinicBrand) {
  if (!(brand.logoBytes && brand.logoContentType)) {
    return null;
  }
  try {
    if (brand.logoContentType === "image/png") {
      return await pdf.embedPng(brand.logoBytes);
    }
    return await pdf.embedJpg(brand.logoBytes);
  } catch {
    return null;
  }
}

function drawChrome(doc: ClinicPdf) {
  const { brand, page } = doc;
  page.drawRectangle({
    borderColor: TEAL,
    borderWidth: 1,
    height: 100,
    width: PDF_PAGE_WIDTH - MARGIN * 2,
    x: MARGIN,
    y: 668,
  });
  if (doc.logo) {
    page.drawImage(doc.logo, {
      height: 72,
      width: 72,
      x: MARGIN + 12,
      y: 682,
    });
  }
  const textX = MARGIN + (doc.logo ? 96 : 16);
  page.drawText(safePdfText(brand.name, 42), {
    color: TEAL,
    font: doc.bold,
    size: 16,
    x: textX,
    y: 740,
  });
  const headerLines = [brand.address, contactLine(brand), brand.website].filter(
    Boolean
  );
  let lineY = 722;
  for (const line of headerLines) {
    page.drawText(safePdfText(line, 62), {
      color: INK,
      font: doc.font,
      size: 9,
      x: textX,
      y: lineY,
    });
    lineY -= 13;
  }

  page.drawLine({
    color: TEAL,
    end: { x: PDF_PAGE_WIDTH - MARGIN, y: 68 },
    start: { x: MARGIN, y: 68 },
    thickness: 1,
  });
  const footerLines = [
    brand.name,
    brand.address,
    contactLine(brand),
    brand.website,
  ].filter(Boolean);
  let footerY = 54;
  for (const line of footerLines) {
    page.drawText(safePdfText(line, 90), {
      color: INK,
      font: doc.font,
      size: 8,
      x: MARGIN,
      y: footerY,
    });
    footerY -= 11;
  }
}

function contactLine(brand: ClinicBrand) {
  return [brand.phone ? `Tel: ${brand.phone}` : "", brand.email]
    .filter(Boolean)
    .join("   ");
}
