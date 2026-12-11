import * as E from "react-email";
import {
  bannerImage,
  baseUrl,
  button,
  container,
  headingStyles,
  hr,
  linkStyle,
  main,
  paragraphStyles,
} from "./mail-constants";

interface OrganisationInviteEmailProps {
  inviterName: string;
  inviteUrl: string;
  organisationName: string;
  roleName: string;
}

export const OrganisationInviteEmail = ({
  organisationName,
  inviterName,
  roleName,
  inviteUrl,
}: OrganisationInviteEmailProps) => (
  <E.Html dir="ltr" lang="en">
    <E.Head />
    <E.Preview>
      You have been invited to join {organisationName} on One Piece App
    </E.Preview>
    <E.Body style={main}>
      <E.Container style={container}>
        <E.Img
          alt="Organisation invite"
          src={`${baseUrl}/mail/onboarding-mail.jpeg`}
          style={bannerImage}
        />
        <E.Heading style={headingStyles}>Join {organisationName}</E.Heading>
        <E.Text style={paragraphStyles}>
          {inviterName} invited you to join <strong>{organisationName}</strong>{" "}
          as <strong>{roleName}</strong>.
        </E.Text>
        <E.Button href={inviteUrl} style={button}>
          Accept invitation
        </E.Button>
        <E.Hr style={hr} />
        <E.Text style={paragraphStyles}>
          Or open this link:
          <br />
          <E.Link href={inviteUrl} style={linkStyle}>
            {inviteUrl}
          </E.Link>
        </E.Text>
        <E.Text style={paragraphStyles}>
          Best regards,
          <br />
          One Piece App
        </E.Text>
      </E.Container>
    </E.Body>
  </E.Html>
);

export default OrganisationInviteEmail;
OrganisationInviteEmail.PreviewProps = {
  inviterName: "Aditya",
  inviteUrl: "https://example.com/invites/sample-token",
  organisationName: "One Piece Demo Org",
  roleName: "org-admin",
} satisfies OrganisationInviteEmailProps;
