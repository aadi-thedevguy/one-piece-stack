import type { Price } from "prisma/generated/client";

/**
 * Enumerates subscription plan names.
 * These are used as unique identifiers in both the database and Dodo Payments.
 */
export const PLANS = {
  FREE: "free",
  STARTER: "starter",
  PRO: "pro",
} as const;

export type Plan = (typeof PLANS)[keyof typeof PLANS];

export const FREE_TRIAL_DAYS = 15;
export const TRIAL_REMINDER_START_DAY = 13;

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
 * - Running the Prisma seed will create paid plans in Dodo Payments and populate the database.
 * - `maxSeats` controls organisation seat limits (`Free` = 3, `Starter` = 10, `Premium` = 20).
 */
export const PRICING_PLANS = {
  [PLANS.FREE]: {
    id: PLANS.FREE,
    isPopular: false,
    name: "Free",
    maxSeats: 3,
    description: "15-day full platform trial for new organisations.",
    features: [
      "3 seats included",
      "15-day free trial",
      "Organisation roles & notes",
      "Community support",
    ],
    prices: {
      [INTERVALS.MONTH]: {
        [CURRENCIES.USD]: 0,
        [CURRENCIES.EUR]: 0,
      },
      [INTERVALS.YEAR]: {
        [CURRENCIES.USD]: 0,
        [CURRENCIES.EUR]: 0,
      },
    },
  },
  [PLANS.STARTER]: {
    id: PLANS.STARTER,
    isPopular: false,
    name: "Starter",
    maxSeats: 10,
    description: "Best option for small teams & growing projects.",
    features: [
      "10 seats included",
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
    maxSeats: 20,
    description: "Best for larger organisations and extended capacity.",
    features: [
      "20 seats included",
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
    maxSeats: number;
    prices: PriceInterval;
    description: string;
    isPopular: boolean;
    features: string[];
  };
};
