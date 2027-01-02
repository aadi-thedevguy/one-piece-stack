export const APPOINTMENT_STATUSES = [
  "CONFIRMED",
  "WAITING",
  "IN_SESSION",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
] as const;

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const PAYMENT_STATUSES = [
  "PENDING",
  "PAID",
  "REFUNDED",
  "FAILED",
] as const;

export const SLOT_MINUTES = 45;
export const WEEKDAY_LABELS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export const DEFAULT_CLINIC_TYPES = [
  {
    name: "General Clinic",
    slug: "general",
    description: "Primary care and general consultations.",
  },
  {
    name: "Dental Clinic",
    slug: "dental",
    description: "Dental care and oral health services.",
  },
  {
    name: "Specialty Clinic",
    slug: "specialty",
    description: "Specialist consultations and procedures.",
  },
] as const;

export function isAppointmentStatus(value: string): value is AppointmentStatus {
  return (APPOINTMENT_STATUSES as readonly string[]).includes(value);
}

export function formatFee(amount: number) {
  return `$${amount}`;
}

const NAME_SPLIT_REGEX = /\s+/;

export function initialsForName(name: string) {
  return name
    .split(NAME_SPLIT_REGEX)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function parseTimeToMinutes(value: string) {
  const [hoursPart, minutesPart] = value.split(":");
  const hours = Number.parseInt(hoursPart ?? "0", 10);
  const minutes = Number.parseInt(minutesPart ?? "0", 10);
  return hours * 60 + minutes;
}

export function formatMinutesAsTime(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function formatDisplayTime(date: Date) {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function ageFromDateOfBirth(dateOfBirth: Date, on = new Date()) {
  let age = on.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const monthDelta = on.getUTCMonth() - dateOfBirth.getUTCMonth();
  if (
    monthDelta < 0 ||
    (monthDelta === 0 && on.getUTCDate() < dateOfBirth.getUTCDate())
  ) {
    age -= 1;
  }
  return age;
}

export function formatDateOnly(date: Date) {
  return date.toISOString().slice(0, 10);
}
