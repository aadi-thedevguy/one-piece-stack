import * as E from "react-email";
import {
  button,
  container,
  headingStyles,
  main,
  paragraphStyles,
} from "./mail-constants";

export const WaiverSignEmail = ({
  clinicName,
  patientName,
  signUrl,
  title,
}: {
  clinicName: string;
  patientName: string;
  signUrl: string;
  title: string;
}) => (
  <E.Html dir="ltr" lang="en">
    <E.Head />
    <E.Preview>
      {clinicName} asked you to sign {title}
    </E.Preview>
    <E.Body style={main}>
      <E.Container style={container}>
        <E.Heading style={headingStyles}>Please sign your waiver</E.Heading>
        <E.Text style={paragraphStyles}>
          Hello {patientName}, {clinicName} sent you “{title}” to review and
          e-sign.
        </E.Text>
        <E.Button href={signUrl} style={button}>
          Review and sign
        </E.Button>
        <E.Text style={paragraphStyles}>
          If the button does not work, open this link: {signUrl}
        </E.Text>
      </E.Container>
    </E.Body>
  </E.Html>
);
