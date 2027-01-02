import {
  journeyInclude,
  summarizeJourneyBill,
} from "~/lib/clinic-journey.server";
import { prisma } from "~/lib/db.server";

export async function loadStaffJourney({
  journeyId,
  where,
}: {
  journeyId: string;
  where: Record<string, unknown>;
}) {
  return prisma.patientJourney.findFirst({
    where: { id: journeyId, ...where },
    include: journeyInclude,
  });
}

export function serializeJourney(
  journey: NonNullable<Awaited<ReturnType<typeof loadStaffJourney>>>
) {
  const bill = summarizeJourneyBill(journey);
  return {
    appointments: journey.appointments.map((appointment) => ({
      doctorName: appointment.doctor.name,
      id: appointment.id,
      startsAt: appointment.startsAt.toISOString(),
      status: appointment.status,
    })),
    bill,
    billStatus: journey.billStatus,
    id: journey.id,
    patientName: journey.patient.name,
    status: journey.status,
    steps: journey.steps.map((step) => ({
      chargeAmount: step.chargeAmount,
      diagnosis: step.diagnosis,
      doctorName: step.doctor?.name ?? null,
      dosage: step.dosage,
      hospitalization: step.hospitalization,
      id: step.id,
      kind: step.kind,
      medicineName: step.medicineName,
      quantity: step.quantity,
      recordedAt: step.recordedAt.toISOString(),
      remarks: step.remarks,
      reportFilename: step.reportFilename,
      surgeryRecommendation: step.surgeryRecommendation,
      testName: step.testName,
    })),
  };
}
