import { createCookie } from "react-router";

const BOOKING_CONFIRMATION_MAX_AGE_SECONDS = 60 * 60 * 2;

const bookingConfirmationCookie = createCookie("booking_confirmation", {
  httpOnly: true,
  maxAge: BOOKING_CONFIRMATION_MAX_AGE_SECONDS,
  path: "/",
  sameSite: "lax",
  secrets: process.env.SESSION_SECRET.split(","),
  secure: process.env.NODE_ENV === "production",
});

export interface BookingConfirmation {
  appointmentId: string;
  showJourney: boolean;
}

export async function bookingConfirmationHeaders(
  confirmation: BookingConfirmation
) {
  return {
    "Set-Cookie": await bookingConfirmationCookie.serialize(confirmation),
  };
}

export async function readBookingConfirmation(request: Request) {
  const value = await bookingConfirmationCookie.parse(
    request.headers.get("Cookie")
  );
  if (!isBookingConfirmation(value)) {
    return null;
  }
  return value;
}

function isBookingConfirmation(value: unknown): value is BookingConfirmation {
  if (!value || typeof value !== "object") {
    return false;
  }
  const confirmation = value as Record<string, unknown>;
  return (
    typeof confirmation.appointmentId === "string" &&
    typeof confirmation.showJourney === "boolean"
  );
}
