import "dotenv/config";
import { faker } from "@faker-js/faker";
import bcrypt from "bcryptjs";
import { UniqueEnforcer } from "enforce-unique";
import { CURRENCIES, INTERVALS, PLANS, PRICING_PLANS } from "~/constants/index";
import { prisma } from "~/lib/db.server";
import {
  ORG_ROLE_ADMIN,
  ORG_ROLE_MEMBER,
  ORG_ROLE_OWNER,
} from "~/lib/organisation";
import {
  createOrganisationWithOwner,
  ensureOrganisationPermissions,
  ensureOrganisationRolesForOrganisation,
  ensureUserHasOrganisation,
} from "~/lib/organisation.server";
import { getOrCreateCustomer, getOrCreateProduct } from "~/lib/payment.server";

const uniqueUsernameEnforcer = new UniqueEnforcer();

function createUser() {
  const firstName = faker.person.firstName();
  const lastName = faker.person.lastName();

  const username = uniqueUsernameEnforcer
    .enforce(
      () =>
        faker.string.alphanumeric({ length: 2 }) +
        "_" +
        faker.internet.username({
          firstName: firstName.toLowerCase(),
          lastName: lastName.toLowerCase(),
        })
    )
    .slice(0, 20)
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_");
  return {
    username,
    name: `${firstName} ${lastName}`,
    email: `${username}@example.com`,
  };
}

// Helper function to create a password hash
export function createPassword(password: string = faker.internet.password()) {
  return {
    hash: bcrypt.hashSync(password, 10),
  };
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Seed script logic is inherently linear and acceptable
async function createPlansAndPrices() {
  console.time("💳 Creating plans...");

  let starterPriceId: string | undefined;
  let starterPlanDbId: string | undefined;
  let starterPriceDbId: string | undefined;

  for (const planKey of Object.keys(PRICING_PLANS)) {
    const plan = PRICING_PLANS[planKey as keyof typeof PRICING_PLANS];

    const createdPlan = await prisma.plan.create({
      data: {
        planID: plan.id,
        name: plan.name,
        description: plan.description,
        isPopular: plan.isPopular,
        features: {
          create: plan.features.map((f) => ({ description: f })),
        },
      },
    });

    for (const interval of Object.values(INTERVALS)) {
      if (plan.prices[interval]) {
        const currencies = Array.from(new Set(Object.values(CURRENCIES)));
        for (const currency of currencies) {
          const amount =
            plan.prices[interval][
              currency as keyof (typeof plan.prices)[typeof interval]
            ];
          if (typeof amount === "number" && amount > 0) {
            const productName = `${plan.name} - ${interval} - ${currency}`;
            const dodoProduct = await getOrCreateProduct({
              name: productName,
              description: plan.description,
              tax_category: "digital_products",
              price: {
                type: "recurring_price",
                price: amount,
                currency,
                payment_frequency_interval: interval,
                payment_frequency_count: 1,
                subscription_period_count: 1,
                subscription_period_interval: interval,
                discount: 0,
                purchasing_power_parity: true,
              },
            });

            const priceID = dodoProduct.product_id;
            console.log(`Using Dodo Product: ${productName} (${priceID})`);

            let price = await prisma.price.findUnique({
              where: { priceID },
            });

            if (!price) {
              price = await prisma.price.create({
                data: {
                  priceID,
                  planId: createdPlan.id,
                  amount,
                  currency,
                  interval,
                },
              });
            }

            if (
              plan.id === PLANS.STARTER &&
              interval === INTERVALS.MONTH &&
              currency === CURRENCIES.USD
            ) {
              starterPriceId = priceID;
              starterPlanDbId = createdPlan.id;
              starterPriceDbId = price.id;
            }
          }
        }
      }
    }
  }
  console.timeEnd("💳 Creating plans...");
  return { starterPriceId, starterPlanDbId, starterPriceDbId };
}

async function seed() {
  console.log("🌱 Seeding...");
  console.time("🌱 Database has been seeded");

  if (!process.env.DODO_PAYMENTS_API_KEY) {
    console.warn(
      "DODO_PAYMENTS_API_KEY is not set. Seeding will continue, but payment features will not work."
    );
  }

  console.time("🧹 Cleaning up the database...");
  // Ordered deletes: children before parents.
  await prisma.organisationInvite.deleteMany();
  await prisma.organisationMember.deleteMany();
  await prisma.organisation.deleteMany();
  await prisma.subscription.deleteMany();
  await prisma.event.deleteMany();
  await prisma.appSettings.deleteMany();
  await prisma.session.deleteMany();
  await prisma.connection.deleteMany();
  await prisma.verification.deleteMany();
  await prisma.password.deleteMany();
  await prisma.userImage.deleteMany();
  await prisma.note.deleteMany();
  await prisma.user.deleteMany();
  await prisma.price.deleteMany();
  await prisma.plan.deleteMany();
  await prisma.role.deleteMany();
  await prisma.permission.deleteMany();
  console.timeEnd("🧹 Cleaned up the database...");

  console.time("🔑 Creating permissions...");
  const entities = ["user", "note"];
  const actions = ["create", "read", "update", "delete"];
  const accesses = ["own", "any"] as const;
  for (const entity of entities) {
    for (const action of actions) {
      for (const access of accesses) {
        await prisma.permission.create({ data: { entity, action, access } });
      }
    }
  }
  console.timeEnd("🔑 Created permissions...");

  console.time("👑 Creating roles...");
  await prisma.role.create({
    data: {
      name: "admin",
      permissions: {
        connect: await prisma.permission.findMany({
          select: { id: true },
          where: { access: "any" },
        }),
      },
    },
  });
  await prisma.role.create({
    data: {
      name: "user",
      permissions: {
        connect: await prisma.permission.findMany({
          select: { id: true },
          where: { access: "own" },
        }),
      },
    },
  });
  await prisma.role.create({
    data: {
      name: "superadmin",
      description:
        "Platform analytics access. Admins listed in SUPERADMIN_EMAILS are also allowed.",
      permissions: {
        connect: await prisma.permission.findMany({
          select: { id: true },
          where: { access: "any" },
        }),
      },
    },
  });
  await ensureOrganisationPermissions();
  console.timeEnd("👑 Created roles...");

  console.time("⚙️ Creating app settings...");
  await prisma.appSettings.create({
    data: { id: "app", eventTrackingEnabled: true },
  });
  console.timeEnd("⚙️ Created app settings");

  console.time("🐨 Creating admin + superadmin user...");
  let adminUser = await prisma.user.create({
    select: { id: true, email: true, name: true, username: true },
    data: {
      email: "thedevguy99@gmail.com",
      username: "thedevguy",
      name: "Aditya",
      active: true,
      password: { create: createPassword("password") },
      roles: {
        connect: [
          { scope_name: { scope: "platform", name: "admin" } },
          { scope_name: { scope: "platform", name: "superadmin" } },
          { scope_name: { scope: "platform", name: "user" } },
        ],
      },
    },
  });
  console.timeEnd("🐨 Created admin + superadmin user");

  const { starterPriceId, starterPlanDbId, starterPriceDbId } =
    await createPlansAndPrices();

  if (starterPriceId && starterPlanDbId && starterPriceDbId) {
    console.time("✨ Creating admin subscription...");

    const customer = await getOrCreateCustomer(
      adminUser.email,
      adminUser.name as string
    );
    console.log(`Using Dodo Customer: ${customer.customer_id}`);

    adminUser = await prisma.user.update({
      where: { id: adminUser.id },
      data: { customerId: customer.customer_id },
      select: { id: true, email: true, name: true, username: true },
    });
    console.timeEnd("✨ Created admin subscription...");
  }

  console.time("🌱 Creating users...");

  const plan = await prisma.plan.findFirst();
  const price = await prisma.price.findFirst({ where: { planId: plan?.id } });
  const createdUsers: Array<{
    id: string;
    email: string;
    username: string;
    name: string | null;
  }> = [];

  for (let i = 0; i < 10; i++) {
    const userData = createUser();
    const user = await prisma.user.create({
      select: { id: true, email: true, username: true, name: true },
      data: {
        ...userData,
        password: { create: createPassword(userData.username) },
        active: i % 2 === 0,
        roles: { connect: { scope_name: { scope: "platform", name: "user" } } },
      },
    });
    createdUsers.push(user);

    if (i % 2 === 0 && plan && price) {
      await prisma.subscription.create({
        data: {
          userId: user.id,
          planId: plan.id,
          priceId: price.id,
          interval: "month",
          status: "active",
          currentPeriodStart: new Date(),
          currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });
    }
  }
  console.timeEnd("✅ Created 10 users.");

  console.time("🏢 Creating organisations for every user...");
  // Demo shared workspace — admin is owner; a few seeded users join as members.
  const demoOrganisation = await createOrganisationWithOwner({
    name: "One Piece Demo Org",
    slug: "one-piece-demo",
    supportEmail: "support@example.com",
    ownerUserId: adminUser.id,
    maxSeats: null,
    setAsPrimary: true,
  });

  const { ownerRole, adminRole, memberRole } =
    await ensureOrganisationRolesForOrganisation(demoOrganisation.id);

  for (const [index, member] of createdUsers.slice(0, 3).entries()) {
    const roleId =
      index === 0 ? adminRole.id : index === 1 ? adminRole.id : memberRole.id;
    await prisma.organisationMember.create({
      data: {
        organisationId: demoOrganisation.id,
        userId: member.id,
        roleId,
      },
    });
  }

  // Every remaining user (and demo joiners) also get a personal primary workspace.
  for (const user of createdUsers) {
    await ensureUserHasOrganisation(user);
  }

  // Admin already has demo as primary via createOrganisationWithOwner.
  await ensureUserHasOrganisation(adminUser);

  console.log(
    `🏢 Seeded organisation /organisation/${demoOrganisation.slug} with tenant roles ${ORG_ROLE_OWNER}/${ORG_ROLE_ADMIN}/${ORG_ROLE_MEMBER} (owner role id ${ownerRole.id.slice(0, 6)}…)`
  );
  console.timeEnd("🏢 Creating organisations for every user...");

  console.timeEnd("🌱 Database has been seeded");
}

seed()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
