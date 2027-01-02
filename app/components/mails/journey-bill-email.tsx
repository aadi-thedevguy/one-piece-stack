import * as E from "react-email";
import {
  button,
  container,
  headingStyles,
  main,
  paragraphStyles,
} from "./mail-constants";

export const JourneyBillEmail = ({
  balanceLabel,
  clinicName,
  fileUrl,
  patientName,
  payUrl,
  prepaidLabel,
}: {
  balanceLabel: string;
  clinicName: string;
  fileUrl: string;
  patientName: string;
  payUrl: string;
  prepaidLabel: string | null;
}) => (
  <E.Html dir="ltr" lang="en">
    <E.Head />
    <E.Preview>
      {clinicName} sent your care invoice. Balance due {balanceLabel}.
    </E.Preview>
    <E.Body style={main}>
      <E.Container style={container}>
        <E.Heading style={headingStyles}>Your care invoice</E.Heading>
        <E.Text style={paragraphStyles}>
          Hello {patientName}, {clinicName} finished this course of care. The
          invoice PDF is attached.
        </E.Text>
        {prepaidLabel ? (
          <E.Text style={paragraphStyles}>
            Prepaid amount: {prepaidLabel}. Remaining balance: {balanceLabel}.
          </E.Text>
        ) : (
          <E.Text style={paragraphStyles}>
            This visit was not prepaid. Amount due: {balanceLabel}.
          </E.Text>
        )}
        <E.Button href={payUrl} style={button}>
          Pay remaining balance
        </E.Button>
        <E.Text style={paragraphStyles}>
          Open your journey file: {fileUrl}
        </E.Text>
        <E.Text style={paragraphStyles}>Payment link: {payUrl}</E.Text>
      </E.Container>
    </E.Body>
  </E.Html>
);
