import { Inngest } from "inngest";
import { renderTrialExpiryReminderEmail } from "~/components/mails/trial-expiry-reminder-email";
import { FREE_TRIAL_DAYS, TRIAL_REMINDER_START_DAY } from "~/constants/index";
import { prisma } from "~/lib/db.server";
import { processEmail } from "~/lib/email.server";
import { ORG_ROLE_OWNER } from "~/lib/organisation";

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const REMINDER_COOLDOWN_MS = 23 * 60 * 60 * 1000;
const TRAILING_SLASH_REGEX = /\/$/;

// Create a client to send and receive events
export const inngest = new Inngest({ id: "one-piece-app" });

export const sendEmailBackground = inngest.createFunction(
  { id: "send-email-background", triggers: [{ event: "email/send" }] },
  async ({ event, step }) => {
    await step.run("execute-email-send", async () => {
      const response = await processEmail(event.data);
      if (response.status === "error") {
        throw new Error(response.error.message || "Failed to send email");
      }
      return response;
    });
  }
);

/**
 * Daily cron job that notifies organisation owners once 13+ days of their
 * 15-day free trial have elapsed without an active paid subscription.
 */
export const sendTrialExpiryReminders = inngest.createFunction(
  {
    id: "send-trial-expiry-reminders",
    triggers: [{ cron: "0 9 * * *" }],
  },
  async ({ step }) => {
    const now = new Date();
    const daysLeftWindowMs =
      (FREE_TRIAL_DAYS - TRIAL_REMINDER_START_DAY) * DAY_IN_MS;
    const reminderCutoff = new Date(now.getTime() + daysLeftWindowMs);
    const cooldownCutoff = new Date(now.getTime() - REMINDER_COOLDOWN_MS);

    const organisations = await step.run(
      "find-expiring-organisations",
      async () =>
        prisma.organisation.findMany({
          where: {
            trialEndsAt: { lte: reminderCutoff },
            OR: [
              { trialReminderLastSentAt: null },
              { trialReminderLastSentAt: { lte: cooldownCutoff } },
            ],
          },
          select: {
            id: true,
            name: true,
            trialEndsAt: true,
            members: {
              where: { role: { name: ORG_ROLE_OWNER } },
              take: 1,
              select: {
                user: {
                  select: {
                    email: true,
                    name: true,
                    username: true,
                    subscription: {
                      select: { status: true, currentPeriodEnd: true },
                    },
                  },
                },
              },
            },
          },
        })
    );

    const serverUrl = (
      process.env.SERVER_URL || "http://localhost:3000"
    ).replace(TRAILING_SLASH_REGEX, "");
    const plansUrl = `${serverUrl}/plans`;
    const from = process.env.EMAIL_FROM;

    let sentCount = 0;
    for (const org of organisations) {
      const owner = org.members[0]?.user;
      if (!owner?.email) {
        continue;
      }

      const sub = owner.subscription;
      const hasActivePaidSub = Boolean(
        sub &&
          (sub.status === "active" || sub.status === "trialing") &&
          new Date(sub.currentPeriodEnd) > now
      );
      if (hasActivePaidSub) {
        continue;
      }

      const trialEndsAt = org.trialEndsAt
        ? new Date(org.trialEndsAt)
        : new Date();
      const msLeft = trialEndsAt.getTime() - now.getTime();
      const daysRemaining =
        msLeft <= 0 ? 0 : Math.max(1, Math.ceil(msLeft / DAY_IN_MS));

      await step.run(`send-trial-reminder-${org.id}`, async () => {
        const { html, text } = await renderTrialExpiryReminderEmail({
          daysRemaining,
          organisationName: org.name,
          ownerName: owner.name ?? owner.username,
          plansUrl,
        });

        const subject =
          daysRemaining === 0
            ? `Your free trial for ${org.name} has expired`
            : `Your free trial for ${org.name} expires in ${daysRemaining} day${daysRemaining === 1 ? "" : "s"}`;

        const response = await processEmail({
          from,
          to: owner.email,
          subject,
          html,
          text,
        });

        if (response.status === "error") {
          throw new Error(
            response.error.message || "Failed to send trial reminder email"
          );
        }

        await prisma.organisation.update({
          where: { id: org.id },
          data: { trialReminderLastSentAt: new Date() },
        });
      });

      sentCount += 1;
    }

    return { checked: organisations.length, sent: sentCount };
  }
);

export const functions = [sendEmailBackground, sendTrialExpiryReminders];
