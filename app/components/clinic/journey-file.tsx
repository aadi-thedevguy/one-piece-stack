import { formatFee } from "~/lib/clinic";

interface JourneyStepView {
  chargeAmount: number;
  diagnosis: string | null;
  doctorName: string | null;
  dosage: string | null;
  hospitalization: string | null;
  id: string;
  kind: string;
  medicineName: string | null;
  quantity: number | null;
  recordedAt: string;
  remarks: string | null;
  reportFilename: string | null;
  surgeryRecommendation: string | null;
  testName: string | null;
}

export function JourneyFileView({
  appointments,
  invoiceHref,
  medicineHref,
  patientName,
  reportHref,
  status,
  steps,
}: {
  appointments: Array<{
    doctorName: string;
    id: string;
    startsAt: string;
    status: string;
  }>;
  invoiceHref: string | null;
  medicineHref: string | null;
  patientName: string;
  reportHref: (stepId: string) => string;
  status: string;
  steps: JourneyStepView[];
}) {
  return (
    <div className="space-y-6">
      <div>
        <p className="text-muted-foreground text-sm">Patient journey file</p>
        <h1 className="font-semibold text-3xl">{patientName}</h1>
        <p className="mt-1 text-sm">Status: {status}</p>
      </div>
      <section className="rounded-3xl border p-5">
        <h2 className="font-semibold text-lg">Appointments</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {appointments.map((appointment) => (
            <li key={appointment.id}>
              {appointment.startsAt} · {appointment.doctorName} ·{" "}
              {appointment.status}
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-3xl border p-5">
        <h2 className="font-semibold text-lg">Care steps</h2>
        <ol className="mt-3 space-y-4">
          {steps.map((step) => (
            <li className="rounded-2xl bg-muted/40 p-4 text-sm" key={step.id}>
              <p className="font-medium">
                {step.kind} · {formatFee(step.chargeAmount)}
              </p>
              <p className="text-muted-foreground">
                {step.recordedAt} · {step.doctorName ?? "Clinic"}
              </p>
              {step.diagnosis ? <p>Diagnosis: {step.diagnosis}</p> : null}
              {step.remarks ? <p>Remarks: {step.remarks}</p> : null}
              {step.testName ? <p>Test: {step.testName}</p> : null}
              {step.medicineName ? (
                <p>
                  Medicine: {step.medicineName}, {step.dosage}, quantity{" "}
                  {step.quantity}
                </p>
              ) : null}
              {step.surgeryRecommendation ? (
                <p>Surgery: {step.surgeryRecommendation}</p>
              ) : null}
              {step.hospitalization ? (
                <p>Hospitalization: {step.hospitalization}</p>
              ) : null}
              {step.reportFilename ? (
                <a
                  className="text-emerald-800 underline"
                  href={reportHref(step.id)}
                >
                  Download {step.reportFilename}
                </a>
              ) : null}
            </li>
          ))}
        </ol>
      </section>
      <div className="flex flex-wrap gap-3">
        {invoiceHref ? (
          <a
            className="clinic-action rounded-full bg-emerald-700 font-semibold text-white"
            href={invoiceHref}
          >
            Download invoice PDF
          </a>
        ) : null}
        {medicineHref ? (
          <a
            className="clinic-action rounded-full border font-semibold"
            href={medicineHref}
          >
            Download medicine invoice
          </a>
        ) : null}
      </div>
    </div>
  );
}
