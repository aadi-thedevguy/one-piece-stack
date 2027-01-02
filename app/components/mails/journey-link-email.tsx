import * as E from "react-email";
import {
  button,
  container,
  headingStyles,
  main,
  paragraphStyles,
} from "./mail-constants";

export const JourneyLinkEmail = ({
  clinicName,
  fileUrl,
  patientName,
}: {
  clinicName: string;
  fileUrl: string;
  patientName: string;
}) => (
  <E.Html dir="ltr" lang="en">
    <E.Head />
    <E.Preview>{clinicName} sent your journey file link</E.Preview>
    <E.Body style={main}>
      <E.Container style={container}>
        <E.Heading style={headingStyles}>Your journey file</E.Heading>
        <E.Text style={paragraphStyles}>
          Hello {patientName}, {clinicName} booked your visit. Open your journey
          file with this link.
        </E.Text>
        <E.Button href={fileUrl} style={button}>
          Open journey file
        </E.Button>
        <E.Text style={paragraphStyles}>
          If the button does not work, open this link: {fileUrl}
        </E.Text>
      </E.Container>
    </E.Body>
  </E.Html>
);
