const requiredHeaders = ["name"] as const;
const bomPattern = /^\uFEFF/;
const linePattern = /\r?\n/;

export const MAX_PATIENT_CSV_BYTES = 10 * 1024 * 1024;

export interface ParsedPatientRow {
  dateOfBirth: Date | null;
  email: string | null;
  name: string;
  phone: string | null;
}

function parseCsvRow(row: string): string[] {
  const values: string[] = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < row.length; index += 1) {
    const character = row[index];
    const nextCharacter = row[index + 1];
    if (character === '"' && quoted && nextCharacter === '"') {
      value += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === "," && !quoted) {
      values.push(value.trim());
      value = "";
    } else {
      value += character;
    }
  }
  values.push(value.trim());
  return values;
}

export function parsePatientCsv(csv: string): ParsedPatientRow[] {
  const rows = csv
    .replace(bomPattern, "")
    .split(linePattern)
    .filter((row) => row.trim());
  if (rows.length < 2) {
    throw new Error("The CSV must contain a header and at least one patient.");
  }

  const headers = parseCsvRow(rows[0] ?? "").map((header) =>
    header.toLowerCase()
  );
  for (const header of requiredHeaders) {
    if (!headers.includes(header)) {
      throw new Error(`The CSV must include a ${header} column.`);
    }
  }

  return rows.slice(1).map((row, index) => {
    const values = parseCsvRow(row);
    const record = Object.fromEntries(
      headers.map((header, headerIndex) => [header, values[headerIndex] ?? ""])
    );
    if (!record.name) {
      throw new Error(`Row ${index + 2} is missing a patient name.`);
    }
    const dateOfBirthValue = record["date of birth"] || record.dateofbirth;
    return {
      name: record.name,
      email: record.email || null,
      phone: record.phone || null,
      dateOfBirth: dateOfBirthValue ? new Date(dateOfBirthValue) : null,
    };
  });
}
