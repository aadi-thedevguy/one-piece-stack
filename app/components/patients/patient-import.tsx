import { useFetcher } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { HoneypotInputs } from "remix-utils/honeypot/react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import type { action } from "~/routes/resources/patients.import";

export function PatientImport() {
  const fetcher = useFetcher<typeof action>();
  const isSubmitting = fetcher.state !== "idle";
  const result = fetcher.data;

  return (
    <section className="rounded-2xl border bg-background p-5 sm:p-6">
      <h2 className="font-semibold text-lg">Import patients</h2>
      <p className="mt-1 text-muted-foreground text-sm">
        Add or update your patient list with a CSV. Existing name and email
        pairs are skipped.
      </p>
      <fetcher.Form
        action="/resources/patients/import"
        className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
        encType="multipart/form-data"
        method="post"
      >
        <AuthenticityTokenInput />
        <HoneypotInputs />
        <div className="grid flex-1 gap-2">
          <Label htmlFor="patient-csv">Patient CSV</Label>
          <Input
            accept=".csv,text/csv"
            id="patient-csv"
            name="file"
            required
            type="file"
          />
        </div>
        <Button className="clinic-action" disabled={isSubmitting} type="submit">
          {isSubmitting ? "Importing…" : "Import CSV"}
        </Button>
      </fetcher.Form>
      {result && "error" in result && result.error ? (
        <p className="mt-3 text-destructive text-sm" role="alert">
          {result.error}
        </p>
      ) : null}
      {result && "imported" in result ? (
        <p className="mt-3 text-emerald-700 text-sm" role="status">
          Imported {result.imported} patients and skipped {result.skipped}{" "}
          duplicates.
        </p>
      ) : null}
    </section>
  );
}
