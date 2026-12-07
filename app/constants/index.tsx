import type { Price } from "prisma/generated/client";

/**
 * Enumerates subscription plan names.
 * These are used as unique identifiers in both the database and Stripe dashboard.
 */
export const PLANS = {
  STARTER: "starter",
  PRO: "pro",
} as const;

export type Plan = (typeof PLANS)[keyof typeof PLANS];

/**
 * Enumerates billing intervals for subscription plans.
 */
export const INTERVALS = {
  MONTH: "Month",
  YEAR: "Year",
} as const;

export type Interval = (typeof INTERVALS)[keyof typeof INTERVALS];

/**
 * Enumerates supported currencies for billing.
 */
export const CURRENCIES = {
  DEFAULT: "USD",
  USD: "USD",
  EUR: "EUR",
} as const;

export type Currency = (typeof CURRENCIES)[keyof typeof CURRENCIES];

/**
 * Defines the structure for each subscription plan.
 *
 * Note:
 * - Running the Prisma seed will create these plans in your Stripe Dashboard and populate the database.
 * - Each plan includes pricing details for each interval and currency.
 * - Plan IDs correspond to the Stripe plan IDs for easy identification.
 * - 'name' and 'description' fields are used in Stripe Checkout and client UI.
 */
export const PRICING_PLANS = {
  [PLANS.STARTER]: {
    id: PLANS.STARTER,
    isPopular: false,
    name: "Starter",
    description: "Best option for personal use & for your next project.",
    features: [
      "10 users included",
      "2 GB of storage",
      "Help center access",
      "Email support",
    ],
    prices: {
      [INTERVALS.MONTH]: {
        [CURRENCIES.USD]: 199,
        [CURRENCIES.EUR]: 199,
      },
      [INTERVALS.YEAR]: {
        [CURRENCIES.USD]: 1990,
        [CURRENCIES.EUR]: 1990,
      },
    },
  },
  [PLANS.PRO]: {
    id: PLANS.PRO,
    name: "Premium",
    description: "Best for large scale uses and extended rights.",
    features: [
      "20 users included",
      "10 GB of storage",
      "24x7 hour support",
      "Unlimited email support",
    ],
    isPopular: true,
    prices: {
      [INTERVALS.MONTH]: {
        [CURRENCIES.USD]: 299,
        [CURRENCIES.EUR]: 299,
      },
      [INTERVALS.YEAR]: {
        [CURRENCIES.USD]: 19_990,
        [CURRENCIES.EUR]: 19_990,
      },
    },
  },
} satisfies PricingPlan;

/**
 * A type helper defining prices for each billing interval and currency.
 */
type PriceInterval<
  I extends Interval = Interval,
  C extends Currency = Currency,
> = {
  [interval in I]: {
    [currency in C]: Price["amount"];
  };
};

/**
 * A type helper defining the structure for subscription pricing plans.
 */
type PricingPlan<T extends Plan = Plan> = {
  [key in T]: {
    id: string;
    name: string;
    prices: PriceInterval;
    description: string;
    isPopular: boolean;
    features: string[];
  };
};
