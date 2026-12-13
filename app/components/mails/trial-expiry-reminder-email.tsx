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

interface TrialExpiryReminderEmailProps {
  daysRemaining: number;
  organisationName: string;
  ownerName: string;
  plansUrl: string;
}

function formatUrgencyText(daysRemaining: number) {
  if (daysRemaining <= 0) {
    return "has expired";
  }
  if (daysRemaining === 1) {
    return "expires in 1 day";
  }
  return `expires in ${daysRemaining} days`;
}

export const TrialExpiryReminderEmail = ({
  ownerName,
  organisationName,
  daysRemaining,
  plansUrl,
}: TrialExpiryReminderEmailProps) => {
  const urgencyText = formatUrgencyText(daysRemaining);

  return (
    <E.Html dir="ltr" lang="en">
      <E.Head />
      <E.Preview>
        Action required: {organisationName}&apos;s free trial {urgencyText}
      </E.Preview>
      <E.Body style={main}>
        <E.Container style={container}>
          <E.Img
            alt="Trial expiry reminder"
            src={`${baseUrl}/mail/onboarding-mail.jpeg`}
            style={bannerImage}
          />
          <E.Heading style={headingStyles}>
            Upgrade {organisationName} to keep access
          </E.Heading>
          <E.Text style={paragraphStyles}>Hi {ownerName},</E.Text>
          <E.Text style={paragraphStyles}>
            Your 15-day free trial for <strong>{organisationName}</strong>{" "}
            {urgencyText}. Once the trial ends without an active paid plan, you
            and all members of your organisation will lose access to your
            workspace and be redirected to the plans page until you upgrade.
          </E.Text>
          <E.Button href={plansUrl} style={button}>
            Choose a Paid Plan
          </E.Button>
          <E.Hr style={hr} />
          <E.Text style={paragraphStyles}>
            Or open this link to upgrade now:
            <br />
            <E.Link href={plansUrl} style={linkStyle}>
              {plansUrl}
            </E.Link>
          </E.Text>
          <E.Text style={paragraphStyles}>
            Best regards,
            <br />
            One Piece Stack
          </E.Text>
        </E.Container>
      </E.Body>
    </E.Html>
  );
};

export async function renderTrialExpiryReminderEmail(
  props: TrialExpiryReminderEmailProps
) {
  const element = <TrialExpiryReminderEmail {...props} />;
  const [html, text] = await Promise.all([
    E.render(element, { pretty: true }),
    E.render(element, { plainText: true, pretty: true }),
  ]);
  return { html, text };
}

export default TrialExpiryReminderEmail;
TrialExpiryReminderEmail.PreviewProps = {
  ownerName: "Aditya",
  organisationName: "One Piece Demo Org",
  daysRemaining: 2,
  plansUrl: "https://example.com/plans",
} satisfies TrialExpiryReminderEmailProps;
