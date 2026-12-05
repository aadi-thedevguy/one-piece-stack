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
  <E.Html>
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
        <E.Link href={inviteUrl} style={button}>
          Accept invitation
        </E.Link>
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
