import { FREE_TRIAL_DAYS, PLANS, PRICING_PLANS } from "~/constants/index";
import { prisma } from "~/lib/db.server";
import { ORG_ROLE_OWNER } from "~/lib/organisation";

const DAY_IN_MS = 24 * 60 * 60 * 1000;

export function getDefaultTrialEndDate(from: Date = new Date()) {
  return new Date(from.getTime() + FREE_TRIAL_DAYS * DAY_IN_MS);
}

export interface OrganisationSubscriptionDetails {
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: Date;
  interval: string;
  planDescription: string | null;
  planId: string;
  planName: string;
  priceAmount: number;
  priceCurrency: string;
  priceInterval: string;
  status: string;
}

export interface OrganisationBillingState {
  daysRemaining: number | null;
  hasAccess: boolean;
  isExpired: boolean;
  isPaid: boolean;
  isTrial: boolean;
  maxSeats: number;
  organisationId: string;
  organisationName: string;
  organisationSlug: string;
  ownerUserId: string | null;
  planName: string;
  status: "active" | "trial" | "expired";
  subscription: OrganisationSubscriptionDetails | null;
  trialEndsAt: Date;
}

export async function getOrganisationBillingStateByOrgId(
  organisationId: string
): Promise<OrganisationBillingState | null> {
  const organisation = await prisma.organisation.findUnique({
    where: { id: organisationId },
    select: {
      id: true,
      name: true,
      slug: true,
      maxSeats: true,
      trialEndsAt: true,
      createdAt: true,
      members: {
        where: { role: { name: ORG_ROLE_OWNER } },
        take: 1,
        select: {
          userId: true,
          user: {
            select: {
              subscription: {
                select: {
                  status: true,
                  interval: true,
                  cancelAtPeriodEnd: true,
                  currentPeriodEnd: true,
                  planId: true,
                  plan: {
                    select: {
                      name: true,
                      description: true,
                      maxSeats: true,
                    },
                  },
                  price: {
                    select: {
                      amount: true,
                      currency: true,
                      interval: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!organisation) {
    return null;
  }

  const now = new Date();
  const ownerMembership = organisation.members[0] ?? null;
  const subscription = ownerMembership?.user.subscription ?? null;
  const trialEndsAt =
    organisation.trialEndsAt ?? getDefaultTrialEndDate(organisation.createdAt);

  const hasActiveSubscription = Boolean(
    subscription &&
      (subscription.status === "active" ||
        subscription.status === "trialing") &&
      subscription.currentPeriodEnd > now
  );

  if (hasActiveSubscription && subscription) {
    return {
      organisationId: organisation.id,
      organisationName: organisation.name,
      organisationSlug: organisation.slug,
      ownerUserId: ownerMembership?.userId ?? null,
      status: "active",
      hasAccess: true,
      isPaid: true,
      isTrial: false,
      isExpired: false,
      trialEndsAt,
      daysRemaining: null,
      planName: subscription.plan.name,
      maxSeats:
        organisation.maxSeats ??
        subscription.plan.maxSeats ??
        PRICING_PLANS[PLANS.STARTER].maxSeats,
      subscription: {
        planId: subscription.planId,
        planName: subscription.plan.name,
        planDescription: subscription.plan.description,
        status: subscription.status,
        interval: subscription.interval,
        currentPeriodEnd: subscription.currentPeriodEnd,
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        priceAmount: subscription.price.amount,
        priceCurrency: subscription.price.currency,
        priceInterval: subscription.price.interval,
      },
    };
  }

  const msRemaining = trialEndsAt.getTime() - now.getTime();
  if (msRemaining > 0) {
    const daysRemaining = Math.max(1, Math.ceil(msRemaining / DAY_IN_MS));
    return {
      organisationId: organisation.id,
      organisationName: organisation.name,
      organisationSlug: organisation.slug,
      ownerUserId: ownerMembership?.userId ?? null,
      status: "trial",
      hasAccess: true,
      isPaid: false,
      isTrial: true,
      isExpired: false,
      trialEndsAt,
      daysRemaining,
      planName: PRICING_PLANS[PLANS.FREE].name,
      maxSeats: organisation.maxSeats ?? PRICING_PLANS[PLANS.FREE].maxSeats,
      subscription: null,
    };
  }

  return {
    organisationId: organisation.id,
    organisationName: organisation.name,
    organisationSlug: organisation.slug,
    ownerUserId: ownerMembership?.userId ?? null,
    status: "expired",
    hasAccess: false,
    isPaid: false,
    isTrial: false,
    isExpired: true,
    trialEndsAt,
    daysRemaining: 0,
    planName: PRICING_PLANS[PLANS.FREE].name,
    maxSeats: organisation.maxSeats ?? PRICING_PLANS[PLANS.FREE].maxSeats,
    subscription: null,
  };
}

export async function getOrganisationBillingStateForUser(
  userId: string
): Promise<OrganisationBillingState | null> {
  const membership = await prisma.organisationMember.findUnique({
    where: { userId },
    select: { organisationId: true },
  });

  if (!membership) {
    return null;
  }

  return getOrganisationBillingStateByOrgId(membership.organisationId);
}
