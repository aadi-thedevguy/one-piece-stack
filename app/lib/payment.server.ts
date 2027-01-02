import DodoPayments from "dodopayments";
import type { ProductCreateParams } from "dodopayments/resources/index";

// This will be initialized only once per server instance.
export const dodoClient = new DodoPayments({
  bearerToken: process.env.DODO_PAYMENTS_API_KEY,
  environment: "test_mode",
});

/**
 * Retrieves or creates a product on Dodo Payments.
 */
export async function getOrCreateProduct(productData: ProductCreateParams) {
  console.log(`Checking for existing product: "${productData.name}"...`);
  for await (const productListResponse of dodoClient.products.list()) {
    if (productListResponse.name === productData.name) {
      console.log(
        `Product "${productData.name}" already exists on Dodo Payments. Re-using.`
      );
      return productListResponse;
    }
  }

  console.log(`Creating product "${productData.name}" on Dodo Payments...`);
  return await dodoClient.products.create(productData);
}

/**
 * Retrieves or creates a customer on Dodo Payments.
 */
export async function getOrCreateCustomer(email: string, name: string) {
  for await (const customer of dodoClient.customers.list({ email })) {
    if (customer) {
      console.log(`Customer with email "${email}" already exists. Re-using.`);
      return customer;
    }
  }

  console.log(`Creating customer for "${email}" on Dodo Payments...`);
  return await dodoClient.customers.create({ email, name });
}

export async function updateSubscription(
  subscriptionId: string,
  newProductId: string
) {
  return dodoClient.subscriptions.changePlan(subscriptionId, {
    product_id: newProductId,
    proration_billing_mode: "prorated_immediately",
    quantity: 0,
  });
}

export async function cancelSubscription(subscriptionId: string) {
  return dodoClient.subscriptions.update(subscriptionId, {
    cancel_at_next_billing_date: true,
  });
}

const CENTS_PER_DOLLAR = 100;

export async function createAppointmentCheckoutSession({
  amountDollars,
  appointmentPaymentId,
  customerEmail,
  customerName,
  returnUrl,
}: {
  amountDollars: number;
  appointmentPaymentId: string;
  customerEmail: string;
  customerName: string;
  returnUrl: string;
}) {
  if (!process.env.DODO_PAYMENTS_API_KEY) {
    throw new Error("Online payment is not configured.");
  }

  const amountCents = amountDollars * CENTS_PER_DOLLAR;
  const product = await getOrCreateProduct({
    name: `CareFlow consultation ${amountCents}`,
    description: "Clinic consultation fee",
    tax_category: "digital_products",
    price: {
      type: "one_time_price",
      price: amountCents,
      currency: "USD",
      discount: 0,
      purchasing_power_parity: false,
    },
  });

  const session = await dodoClient.checkoutSessions.create({
    customer: {
      email: customerEmail,
      name: customerName,
    },
    product_cart: [{ product_id: product.product_id, quantity: 1 }],
    metadata: { appointmentPaymentId },
    return_url: returnUrl,
  });

  if (!session.checkout_url) {
    throw new Error("Failed to create the payment checkout.");
  }

  return session.checkout_url;
}

export async function createJourneyCheckoutSession({
  amountDollars,
  customerEmail,
  customerName,
  journeyId,
  returnUrl,
}: {
  amountDollars: number;
  customerEmail: string;
  customerName: string;
  journeyId: string;
  returnUrl: string;
}) {
  if (!process.env.DODO_PAYMENTS_API_KEY) {
    throw new Error("Online payment is not configured.");
  }

  const amountCents = amountDollars * CENTS_PER_DOLLAR;
  const product = await getOrCreateProduct({
    name: `CareFlow journey balance ${amountCents}`,
    description: "Clinic journey balance",
    tax_category: "digital_products",
    price: {
      type: "one_time_price",
      price: amountCents,
      currency: "USD",
      discount: 0,
      purchasing_power_parity: false,
    },
  });

  const session = await dodoClient.checkoutSessions.create({
    customer: {
      email: customerEmail,
      name: customerName,
    },
    product_cart: [{ product_id: product.product_id, quantity: 1 }],
    metadata: { journeyId },
    return_url: returnUrl,
  });

  if (!session.checkout_url) {
    throw new Error("Failed to create the payment checkout.");
  }

  return session.checkout_url;
}
