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
export const PDF_MARGIN = 36;
const HEADER_BOTTOM = 640;
const FOOTER_TOP = 92;
const INK = rgb(0.08, 0.08, 0.08);
const RULE = rgb(0.12, 0.12, 0.12);
const MUTED = rgb(0.25, 0.25, 0.25);

const SMALL_NUMBERS = [
  "Zero",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
] as const;
const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
] as const;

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
  if (doc.y - needed >= FOOTER_TOP + 8) {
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
  ensurePdfSpace(doc, size + 5);
  doc.page.drawText(safePdfText(text, 96), {
    color: INK,
    font: options?.bold ? doc.bold : doc.font,
    size,
    x: options?.x ?? PDF_MARGIN,
    y: doc.y,
  });
  doc.y -= size + 5;
}

export function drawCenteredTitle(doc: ClinicPdf, title: string) {
  ensurePdfSpace(doc, 30);
  const size = 16;
  const text = safePdfText(title, 52);
  const width = doc.bold.widthOfTextAtSize(text, size);
  doc.page.drawText(text, {
    color: INK,
    font: doc.bold,
    size,
    x: (PDF_PAGE_WIDTH - width) / 2,
    y: doc.y,
  });
  doc.y -= 22;
}

export function drawDashedRule(doc: ClinicPdf) {
  ensurePdfSpace(doc, 12);
  doc.page.drawLine({
    color: RULE,
    dashArray: [2, 2],
    end: { x: PDF_PAGE_WIDTH - PDF_MARGIN, y: doc.y },
    start: { x: PDF_MARGIN, y: doc.y },
    thickness: 0.8,
  });
  doc.y -= 12;
}

export function drawSectionHeading(doc: ClinicPdf, title: string) {
  drawDashedRule(doc);
  drawCenteredTitle(doc, title);
  drawDashedRule(doc);
}

export function drawInfoBox(
  doc: ClinicPdf,
  leftTitle: string,
  leftLines: string[],
  rightTitle: string,
  rightLines: string[]
) {
  const lineCount = Math.max(leftLines.length, rightLines.length);
  const boxHeight = 30 + lineCount * 14;
  ensurePdfSpace(doc, boxHeight + 10);
  const top = doc.y + 10;
  const bottom = top - boxHeight;
  const mid = PDF_PAGE_WIDTH / 2;
  doc.page.drawRectangle({
    borderColor: RULE,
    borderWidth: 1.1,
    height: boxHeight,
    width: PDF_PAGE_WIDTH - PDF_MARGIN * 2,
    x: PDF_MARGIN,
    y: bottom,
  });
  doc.page.drawLine({
    color: RULE,
    end: { x: mid, y: bottom },
    start: { x: mid, y: top },
    thickness: 1.1,
  });
  drawBoxColumn(doc, PDF_MARGIN + 10, top - 16, leftTitle, leftLines);
  drawBoxColumn(doc, mid + 10, top - 16, rightTitle, rightLines);
  doc.y = bottom - 16;
}

export function drawPdfTableHeader(
  doc: ClinicPdf,
  columns: Array<{ label: string; x: number; right?: number }>
) {
  ensurePdfSpace(doc, 18);
  for (const column of columns) {
    const text = safePdfText(column.label, 24);
    const x = column.right
      ? column.right - doc.bold.widthOfTextAtSize(text, 9)
      : column.x;
    doc.page.drawText(text, {
      color: INK,
      font: doc.bold,
      size: 9,
      x,
      y: doc.y,
    });
  }
  doc.y -= 8;
  drawDashedRule(doc);
}

export function drawPdfTableRow(
  doc: ClinicPdf,
  cells: Array<{ text: string; x: number; right?: number; maxChars?: number }>
) {
  const wrapped = cells.map((cell) =>
    wrapPdfText(cell.text, cell.maxChars ?? 42)
  );
  const lineCount = Math.max(...wrapped.map((lines) => lines.length), 1);
  ensurePdfSpace(doc, lineCount * 14 + 8);
  for (let lineIndex = 0; lineIndex < lineCount; lineIndex += 1) {
    for (const [cellIndex, cell] of cells.entries()) {
      const line = wrapped[cellIndex]?.[lineIndex];
      if (!line) {
        continue;
      }
      const text = safePdfText(line, cell.maxChars ?? 42);
      const x = cell.right
        ? cell.right - doc.font.widthOfTextAtSize(text, 9)
        : cell.x;
      doc.page.drawText(text, {
        color: INK,
        font: doc.font,
        size: 9,
        x,
        y: doc.y,
      });
    }
    doc.y -= 14;
  }
  doc.y -= 4;
}

export function drawTotalsBlock(
  doc: ClinicPdf,
  rows: Array<{ bold?: boolean; label: string; value: string }>
) {
  ensurePdfSpace(doc, rows.length * 16 + 10);
  const labelX = 318;
  const valueRight = PDF_PAGE_WIDTH - PDF_MARGIN;
  for (const row of rows) {
    const font = row.bold ? doc.bold : doc.font;
    const size = row.bold ? 12 : 10;
    doc.page.drawText(safePdfText(row.label, 28), {
      color: INK,
      font,
      size,
      x: labelX,
      y: doc.y,
    });
    const value = safePdfText(row.value, 16);
    doc.page.drawText(value, {
      color: INK,
      font,
      size,
      x: valueRight - font.widthOfTextAtSize(value, size),
      y: doc.y,
    });
    doc.y -= size + 6;
  }
}

export function drawAmountInWords(doc: ClinicPdf, amount: number) {
  drawPdfText(doc, "In Words:", { bold: true, size: 10 });
  for (const line of wrapPdfText(amountInWords(amount), 88)) {
    drawPdfText(doc, line, { size: 10 });
  }
}

export function formatPdfMoney(amount: number) {
  return `$${amount.toFixed(2)}`;
}

export function amountInWords(amount: number) {
  const absolute = Math.abs(amount);
  const dollars = Math.floor(absolute);
  const cents = Math.round((absolute - dollars) * 100);
  const dollarWords = `${integerToWords(dollars)} Dollar${dollars === 1 ? "" : "s"}`;
  if (cents === 0) {
    return `${dollarWords} Only.`;
  }
  return `${dollarWords} and ${integerToWords(cents)} Cent${cents === 1 ? "" : "s"} Only.`;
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

export function formatPdfDate(value: Date | null | undefined) {
  return value ? value.toISOString().slice(0, 10) : "";
}

function drawBoxColumn(
  doc: ClinicPdf,
  x: number,
  y: number,
  title: string,
  lines: string[]
) {
  doc.page.drawText(safePdfText(title, 28), {
    color: INK,
    font: doc.bold,
    size: 9,
    x,
    y,
  });
  let lineY = y - 16;
  for (const [index, line] of lines.entries()) {
    doc.page.drawText(safePdfText(line, 42), {
      color: INK,
      font: index === 0 ? doc.bold : doc.font,
      size: 9,
      x,
      y: lineY,
    });
    lineY -= 14;
  }
}

function integerToWords(value: number): string {
  if (value < 20) {
    return SMALL_NUMBERS[value] ?? "Zero";
  }
  if (value < 100) {
    const ten = TENS[Math.floor(value / 10)] ?? "";
    const rest = value % 10;
    return rest === 0 ? ten : `${ten} ${SMALL_NUMBERS[rest]}`;
  }
  if (value < 1000) {
    const rest = value % 100;
    const hundred = `${SMALL_NUMBERS[Math.floor(value / 100)]} Hundred`;
    return rest === 0 ? hundred : `${hundred} ${integerToWords(rest)}`;
  }
  if (value < 1_000_000) {
    const rest = value % 1000;
    const thousand = `${integerToWords(Math.floor(value / 1000))} Thousand`;
    return rest === 0 ? thousand : `${thousand} ${integerToWords(rest)}`;
  }
  return String(value);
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
    borderColor: RULE,
    borderWidth: 1.3,
    height: 112,
    width: PDF_PAGE_WIDTH - PDF_MARGIN * 2,
    x: PDF_MARGIN,
    y: 656,
  });
  page.drawRectangle({
    borderColor: RULE,
    borderDashArray: [2, 2],
    borderWidth: 1,
    height: 88,
    width: 88,
    x: PDF_MARGIN + 12,
    y: 668,
  });
  if (doc.logo) {
    page.drawImage(doc.logo, {
      height: 74,
      width: 74,
      x: PDF_MARGIN + 19,
      y: 675,
    });
  }
  drawHeaderLine(doc, brand.name.toUpperCase(), doc.bold, 20, 734, INK);
  const headerLines = [brand.address, contactLine(brand), brand.website].filter(
    Boolean
  );
  let lineY = 712;
  for (const line of headerLines) {
    drawHeaderLine(doc, line, doc.font, 9, lineY, MUTED);
    lineY -= 13;
  }

  page.drawLine({
    color: RULE,
    end: { x: PDF_PAGE_WIDTH - PDF_MARGIN, y: 80 },
    start: { x: PDF_MARGIN, y: 80 },
    thickness: 1,
  });
  const footerLines = [
    brand.name,
    brand.address,
    contactLine(brand),
    brand.website,
  ].filter(Boolean);
  let footerY = 66;
  for (const line of footerLines) {
    const text = safePdfText(line, 70);
    const width = doc.font.widthOfTextAtSize(text, 8);
    page.drawText(text, {
      color: MUTED,
      font: doc.font,
      size: 8,
      x: PDF_PAGE_WIDTH - PDF_MARGIN - width,
      y: footerY,
    });
    footerY -= 11;
  }
}

function drawHeaderLine(
  doc: ClinicPdf,
  text: string,
  font: PDFFont,
  size: number,
  y: number,
  color: ReturnType<typeof rgb>
) {
  const safe = safePdfText(text, 52);
  const width = font.widthOfTextAtSize(safe, size);
  const areaLeft = PDF_MARGIN + 112;
  const areaRight = PDF_PAGE_WIDTH - PDF_MARGIN - 10;
  const x = areaLeft + Math.max(0, (areaRight - areaLeft - width) / 2);
  doc.page.drawText(safe, { color, font, size, x, y });
}

function contactLine(brand: ClinicBrand) {
  return [brand.phone ? `Tel: ${brand.phone}` : "", brand.email]
    .filter(Boolean)
    .join("   |   ");
}
