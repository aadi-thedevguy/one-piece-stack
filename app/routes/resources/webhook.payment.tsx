import type { Payment as BasePayment } from "dodopayments/resources/payments";
import { type ActionFunctionArgs, data } from "react-router";
import { Webhook } from "standardwebhooks";
import { SubscriptionEmail } from "~/components/mails/subscription-email";
import { PLANS, PRICING_PLANS } from "~/constants/index";
import { trackEvent } from "~/lib/analytics.server";
import { markAppointmentPaymentPaid } from "~/lib/clinic.server";
import { markJourneyBillPaid } from "~/lib/clinic-journey.server";
import { prisma } from "~/lib/db.server";
import { sendEmail } from "~/lib/email.server";
import { ORG_ROLE_OWNER } from "~/lib/organisation";
import { dodoClient } from "~/lib/payment.server";
import { DodoSubscriptionWebhookSchema } from "~/lib/validations";

const dodoWebhookSecret = process.env.DODO_PAYMENTS_WEBHOOK_SECRET;
type Payment = BasePayment & { payload_type: string };
interface WebhookPayload {
  data: Payment;
  type: string;
}

async function getDodoEvent(request: Request) {
  if (!dodoWebhookSecret) {
    throw new Error("Dodo Payments webhook secret not configured");
  }

  const webhookHeaders = {
    "webhook-id": request.headers.get("webhook-id") || "",
    "webhook-signature": request.headers.get("webhook-signature") || "",
    "webhook-timestamp": request.headers.get("webhook-timestamp") || "",
  };
  const payload = await request.text();
  const webhook = new Webhook(dodoWebhookSecret);

  await webhook.verify(payload, webhookHeaders);
  console.log("✅ Webhook Verified Successfully");

  const event = JSON.parse(payload) as WebhookPayload;
  console.log("📥 Received Webhook Type:", event.type);
  return event;
}

async function syncOwnerOrganisationSeats(userId: string, maxSeats: number) {
  const ownedMembership = await prisma.organisationMember.findUnique({
    where: { userId },
    select: { organisationId: true, role: { select: { name: true } } },
  });
  if (ownedMembership?.role.name === ORG_ROLE_OWNER) {
    await prisma.organisation.update({
      where: { id: ownedMembership.organisationId },
      data: { maxSeats },
    });
  }
}

async function handleSubscriptionUpsert(event: WebhookPayload) {
  const { data: subscriptionData, error } =
    DodoSubscriptionWebhookSchema.safeParse(event.data);
  if (error) {
    return data({ message: "Invalid payload", errors: error.errors }, 400);
  }
  const { customer, subscription_id: subscriptionId } = subscriptionData;

  const user = await prisma.user.findFirst({
    where: { customerId: customer.customer_id },
    select: { id: true, email: true, name: true },
  });
  if (!user) throw new Error("User not found for customer ID.");

  const dodoSubscription =
    await dodoClient.subscriptions.retrieve(subscriptionId);

  const price = await prisma.price.findUnique({
    where: { priceID: dodoSubscription.product_id },
    include: { plan: true },
  });

  if (!price?.plan) {
    throw new Error("Price or Plan not found for the subscription product.");
  }

  await prisma.subscription.upsert({
    where: { userId: user.id },
    create: {
      id: dodoSubscription.subscription_id,
      planId: price.plan.id,
      userId: user.id,
      interval: price.interval,
      priceId: price.id,
      status: dodoSubscription.status,
      currentPeriodStart: new Date(dodoSubscription.created_at),
      currentPeriodEnd: new Date(dodoSubscription.next_billing_date),
      cancelAtPeriodEnd: dodoSubscription.cancel_at_next_billing_date,
    },
    update: {
      id: dodoSubscription.subscription_id,
      planId: price.plan.id,
      interval: price.interval,
      priceId: price.id,
      status: dodoSubscription.status,
      currentPeriodStart: new Date(dodoSubscription.created_at),
      currentPeriodEnd: new Date(dodoSubscription.next_billing_date),
      cancelAtPeriodEnd: dodoSubscription.cancel_at_next_billing_date,
    },
  });

  const targetMaxSeats =
    dodoSubscription.status === "active"
      ? price.plan.maxSeats
      : PRICING_PLANS[PLANS.FREE].maxSeats;
  await syncOwnerOrganisationSeats(user.id, targetMaxSeats);

  const isCreated = event.type === "subscription.created";
  await sendEmail({
    to: user.email,
    subject: isCreated
      ? "Subscription Confirmation"
      : "Your Subscription Has Been Updated",
    react: (
      <SubscriptionEmail
        action={isCreated ? "created" : "updated"}
        planName={price.plan.name}
        userFirstName={user.name ?? "there"}
      />
    ),
  });

  await trackEvent({
    type: `subscription.webhook.${event.type.split(".").at(-1)}`,
    userId: user.id,
    metadata: {
      subscriptionId: dodoSubscription.subscription_id,
      status: dodoSubscription.status,
      plan: price.plan.name,
    },
  });

  return data({ message: "Success" });
}

async function handleSubscriptionCancelled(event: WebhookPayload) {
  const { data: subscriptionData, error } =
    DodoSubscriptionWebhookSchema.safeParse(event.data);
  if (error) {
    return data({ message: "Invalid payload", errors: error.errors }, 400);
  }
  const { subscription_id: subscriptionId } = subscriptionData;

  const dbSubscription = await prisma.subscription.findUnique({
    where: { id: subscriptionId },
    include: {
      user: { select: { email: true, name: true } },
      plan: { select: { name: true } },
    },
  });

  if (dbSubscription?.user) {
    await prisma.subscription.update({
      where: { id: subscriptionId },
      data: {
        status: "cancelled",
        cancelledAt: new Date(),
      },
    });

    await syncOwnerOrganisationSeats(
      dbSubscription.userId,
      PRICING_PLANS[PLANS.FREE].maxSeats
    );

    await sendEmail({
      to: dbSubscription.user.email,
      subject: "Your Subscription Has Been Cancelled",
      react: (
        <SubscriptionEmail
          action="cancelled"
          planName={dbSubscription.plan.name}
          userFirstName={dbSubscription.user.name ?? "there"}
        />
      ),
    });

    await trackEvent({
      type: "subscription.webhook.cancelled",
      userId: dbSubscription.userId,
      metadata: { subscriptionId },
    });
  }

  return data({ message: "Success" });
}

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== "POST") {
    return data({ message: "Method not allowed" }, { status: 405 });
  }

  if (!dodoWebhookSecret) {
    return data(
      { message: "Dodo Payments webhook secret not configured" },
      { status: 500 }
    );
  }

  let event: WebhookPayload;
  try {
    event = await getDodoEvent(request);
  } catch (err: unknown) {
    console.error("Webhook signature verification failed:", err);
    return data({ message: "Invalid webhook signature" }, { status: 401 });
  }

  try {
    switch (event.type) {
      case "payment.succeeded": {
        const appointmentPaymentId = event.data.metadata?.appointmentPaymentId;
        if (appointmentPaymentId) {
          await markAppointmentPaymentPaid({
            appointmentPaymentId,
            providerId: event.data.payment_id,
          });
          return data({ message: "Success" });
        }
        const journeyId = event.data.metadata?.journeyId;
        if (journeyId) {
          await markJourneyBillPaid({
            journeyId,
            providerId: event.data.payment_id,
          });
          return data({ message: "Success" });
        }
        return data({ message: "Ignored payment without clinic metadata" });
      }
      case "subscription.created":
      case "subscription.updated":
      case "subscription.plan_changed":
        return await handleSubscriptionUpsert(event);
      case "subscription.cancelled":
        return await handleSubscriptionCancelled(event);
      default:
        console.log(`Unhandled event type: ${event.type}`);
        return data({ message: "Unhandled event type" });
    }
  } catch (err: unknown) {
    console.error("Webhook processing error:", err);
    return data({ message: "An error occurred" }, 500);
  }
}
