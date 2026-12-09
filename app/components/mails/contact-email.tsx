import * as E from "react-email";
import {
  container,
  headingStyles,
  hr,
  main,
  paragraphStyles,
} from "./mail-constants";

interface ContactEmailProps {
  email: string;
  issue: string;
  name: string;
}

export function ContactEmail({ name, email, issue }: ContactEmailProps) {
  return (
    <E.Html dir="ltr" lang="en">
      <E.Head />
      <E.Preview>
        Customer query from {name}: {issue.slice(0, 80)}
      </E.Preview>
      <E.Body style={main}>
        <E.Container style={container}>
          <E.Heading style={headingStyles}>Customer Query</E.Heading>
          <E.Text style={paragraphStyles}>
            A new contact form submission was received.
          </E.Text>
          <E.Hr style={hr} />
          <E.Text style={paragraphStyles}>
            <strong>Name:</strong> {name}
          </E.Text>
          <E.Text style={paragraphStyles}>
            <strong>Email:</strong>{" "}
            <E.Link href={`mailto:${email}`}>{email}</E.Link>
          </E.Text>
          <E.Text style={paragraphStyles}>
            <strong>Issue:</strong>
          </E.Text>
          <E.Text
            style={{
              ...paragraphStyles,
              textAlign: "left" as const,
              whiteSpace: "pre-wrap" as const,
            }}
          >
            {issue}
          </E.Text>
          <E.Hr style={hr} />
          <E.Text style={paragraphStyles}>
            Reply directly to the sender at {email}.
          </E.Text>
        </E.Container>
      </E.Body>
    </E.Html>
  );
}

export default ContactEmail;
ContactEmail.PreviewProps = {
  email: "luffy@example.com",
  issue: "Having trouble inviting a teammate to my organisation workspace.",
  name: "Monkey D. Luffy",
} satisfies ContactEmailProps;
