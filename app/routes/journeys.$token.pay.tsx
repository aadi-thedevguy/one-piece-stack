import { data, Form, useLoaderData } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { HoneypotInputs } from "remix-utils/honeypot/react";
import { Button } from "~/components/ui/button";
import { formatFee } from "~/lib/clinic";
import { findJourneyByToken } from "~/lib/clinic-journey.server";
import { validateCSRF } from "~/lib/csrf.server";
import { checkHoneypot } from "~/lib/honeypot.server";
import { createJourneyCheckoutSession } from "~/lib/payment.server";
import { getDomainUrl } from "~/lib/utils";
import type { Route } from "./+types/journeys.$token.pay";

export async function loader({ params }: Route.LoaderArgs) {
  const journey = await findJourneyByToken(params.token);
  if (!journey) {
    throw new Response("Journey not found", { status: 404 });
  }
  return {
    balanceDue: journey.balanceDue,
    billStatus: journey.billStatus,
    patientName: journey.patient.name,
    prepaidAmount: journey.prepaidAmount,
    status: journey.status,
    token: params.token,
    totalAmount: journey.totalAmount,
  };
}

export async function action({ params, request }: Route.ActionArgs) {
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  checkHoneypot(formData);
  const journey = await findJourneyByToken(params.token);
  if (!journey || journey.status !== "FINISHED") {
    throw new Response("Invoice not found", { status: 404 });
  }
  if (journey.billStatus === "PAID" || journey.balanceDue <= 0) {
    return data({ message: "No balance is due." });
  }
  if (!process.env.DODO_PAYMENTS_API_KEY) {
    return data({
      message:
        "Online payment is not configured. The bill stays unpaid until a verified payment webhook arrives.",
    });
  }
  const checkoutUrl = await createJourneyCheckoutSession({
    amountDollars: journey.balanceDue,
    customerEmail: journey.patient.email ?? "",
    customerName: journey.patient.name,
    journeyId: journey.id,
    returnUrl: `${getDomainUrl(request)}/journeys/${params.token}/pay`,
  });
  return Response.redirect(checkoutUrl);
}

export default function JourneyPayRoute({ actionData }: Route.ComponentProps) {
  const loaderData = useLoaderData<typeof loader>();
  return (
    <main className="mx-auto max-w-lg px-5 py-16">
      <h1 className="font-semibold text-3xl">Journey payment</h1>
      <p className="mt-3 text-sm">{loaderData.patientName}</p>
      <p className="mt-2 text-sm">
        Total charges: {formatFee(loaderData.totalAmount)}
      </p>
      <p className="text-sm">
        Prepaid amount: {formatFee(loaderData.prepaidAmount)}
      </p>
      <p className="text-sm">Balance due: {formatFee(loaderData.balanceDue)}</p>
      <p className="mt-2 text-sm">Bill status: {loaderData.billStatus}</p>
      {actionData && "message" in actionData ? (
        <p className="mt-4 text-sm">{actionData.message}</p>
      ) : null}
      {loaderData.billStatus !== "PAID" && loaderData.balanceDue > 0 ? (
        <Form className="mt-6" method="post">
          <AuthenticityTokenInput />
          <HoneypotInputs />
          <Button className="clinic-action" type="submit">
            Pay {formatFee(loaderData.balanceDue)}
          </Button>
        </Form>
      ) : null}
    </main>
  );
}
