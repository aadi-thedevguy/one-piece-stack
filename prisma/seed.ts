import "dotenv/config";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { faker } from "@faker-js/faker";
import bcrypt from "bcryptjs";
import { UniqueEnforcer } from "enforce-unique";
import { CURRENCIES, INTERVALS, PLANS, PRICING_PLANS } from "~/constants/index";
import { getDefaultTrialEndDate } from "~/lib/billing.server";
import { ensureClinicTypes, upsertClinicProfile } from "~/lib/clinic.server";
import { ensureWaiverTemplate } from "~/lib/clinic-waiver.server";
import { prisma } from "~/lib/db.server";
import {
  ORG_ROLE_COMPOUNDER,
  ORG_ROLE_JUNIOR_DOCTOR,
  ORG_ROLE_MEMBER,
  ORG_ROLE_OWNER,
  ORG_ROLE_RECEPTIONIST,
  ORG_ROLE_SENIOR_DOCTOR,
} from "~/lib/organisation";
import {
  createOrganisationWithOwner,
  ensureOrganisationPermissions,
  ensureOrganisationRolesForOrganisation,
  ensureUserHasOrganisation,
} from "~/lib/organisation.server";
import { getOrCreateCustomer, getOrCreateProduct } from "~/lib/payment.server";

const uniqueUsernameEnforcer = new UniqueEnforcer();
const USERNAME_SANITIZE_REGEX = /[^a-z0-9_]/g;

function createUser() {
  const firstName = faker.person.firstName();
  const lastName = faker.person.lastName();

  const username = uniqueUsernameEnforcer
    .enforce(
      () =>
        `${faker.string.alphanumeric({ length: 2 })}_${faker.internet.username({
          firstName: firstName.toLowerCase(),
          lastName: lastName.toLowerCase(),
        })}`
    )
    .slice(0, 20)
    .toLowerCase()
    .replace(USERNAME_SANITIZE_REGEX, "_");
  return {
    username,
    name: `${firstName} ${lastName}`,
    email: `${username}@example.com`,
  };
}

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
        maxSeats: plan.maxSeats,
        isPopular: plan.isPopular,
        features: {
          create: plan.features.map((f) => ({ description: f })),
        },
      },
    });

    for (const interval of Object.values(INTERVALS)) {
      if (!plan.prices[interval]) {
        continue;
      }
      const currencies = Array.from(new Set(Object.values(CURRENCIES)));
      for (const currency of currencies) {
        const amount =
          plan.prices[interval][
            currency as keyof (typeof plan.prices)[typeof interval]
          ];
        if (typeof amount !== "number") {
          continue;
        }

        // $0 Free plan does not require a Dodo Payments product.
        if (amount === 0) {
          const priceID = `free_${plan.id}_${interval.toLowerCase()}_${currency.toLowerCase()}`;
          await prisma.price.upsert({
            where: { priceID },
            create: {
              priceID,
              planId: createdPlan.id,
              amount: 0,
              currency,
              interval,
            },
            update: {},
          });
          continue;
        }

        const productName = `${plan.name} - ${interval} - ${currency}`;
        let priceID = `local_${plan.id}_${interval.toLowerCase()}_${currency.toLowerCase()}`;

        if (process.env.DODO_PAYMENTS_API_KEY) {
          try {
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
            priceID = dodoProduct.product_id;
            console.log(`Using Dodo Product: ${productName} (${priceID})`);
          } catch (error) {
            console.warn(
              `Skipping remote Dodo product sync for "${productName}" (${error instanceof Error ? error.message : "error"}); using local fallback priceID.`
            );
          }
        }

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
  console.timeEnd("💳 Creating plans...");
  return { starterPriceId, starterPlanDbId, starterPriceDbId };
}

async function seed() {
  console.log("🌱 Seeding...");
  console.time("🌱 Database has been seeded");

  if (!process.env.DODO_PAYMENTS_API_KEY) {
    console.warn(
      "DODO_PAYMENTS_API_KEY is not set. Seeding will continue, but payment checkout will not work."
    );
  }

  console.time("🧹 Cleaning up the database...");
  // Ordered deletes: children before parents.
  await prisma.visitNote.deleteMany();
  await prisma.appointmentPayment.deleteMany();
  await prisma.appointment.deleteMany();
  await prisma.doctorHoliday.deleteMany();
  await prisma.availability.deleteMany();
  await prisma.businessHour.deleteMany();
  await prisma.patient.deleteMany();
  await prisma.doctor.deleteMany();
  await prisma.clinic.deleteMany();
  await prisma.clinicType.deleteMany();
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

  // ---------------------------------------------------------------------------
  // PERMISSIONS GUIDE (How to add permissions when creating a new DB entity)
  // ---------------------------------------------------------------------------
  // 1. Check whether the entity already exists in the `Permission` table
  //    (`@@unique([action, entity, access])`). Examples already defined:
  //    - Platform / feature entities: "user", "note" (actions: create/read/update/delete, access: "own" | "any")
  //    - Organisation entities: "organisation", "member", "role", "invite" (access: "any")
  // 2. If the entity ALREADY exists (for example "note"), REUSE the existing
  //    Permission rows via `upsert` and connect them to your roles rather than
  //    creating duplicate entities or mismatched names.
  // 3. If you add a NEW Prisma model/entity that needs RBAC:
  //    - Add its entity string to `entities` below (with `own`/`any`), AND
  //    - If organisation roles should grant/toggle permissions on it in
  //      `/organisation/$slug/dashboard`, also add it to `ORG_ADMIN_ENTITIES`
  //      or `ensureOrganisationPermissions()` in `app/lib/organisation.server.ts`.
  // ---------------------------------------------------------------------------
  console.time("🔑 Creating permissions...");
  const entities = [
    "user",
    "note",
    "clinic",
    "doctor",
    "patient",
    "appointment",
    "waiver",
  ];
  const actions = ["create", "read", "update", "delete"];
  const accesses = ["own", "any"] as const;
  for (const entity of entities) {
    for (const action of actions) {
      for (const access of accesses) {
        await prisma.permission.upsert({
          where: {
            action_entity_access: { entity, action, access },
          },
          create: { entity, action, access },
          update: {},
        });
      }
    }
  }
  await ensureOrganisationPermissions();
  console.timeEnd("🔑 Created permissions...");

  // Platform roles: ONLY `user` and `superadmin` exist on scope = "platform".
  // Organisation Admins ("owner") are strictly tenant-scoped inside OrganisationMember.
  console.time("👑 Creating platform roles...");
  await prisma.role.create({
    data: {
      name: "user",
      scope: "platform",
      description: "Standard signed-in user",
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
      scope: "platform",
      description:
        "Platform owner / developer with global analytics and cross-organisation management.",
      permissions: {
        connect: await prisma.permission.findMany({
          select: { id: true },
          where: { access: "any" },
        }),
      },
    },
  });
  console.timeEnd("👑 Created platform roles...");

  console.time("⚙️ Creating app settings...");
  await prisma.appSettings.create({
    data: { id: "app", eventTrackingEnabled: true },
  });
  console.timeEnd("⚙️ Created app settings");

  console.time("🐨 Creating superadmin user...");
  let superadminUser = await prisma.user.create({
    select: { id: true, email: true, name: true, username: true },
    data: {
      email: "thedevguy99@gmail.com",
      username: "thedevguy",
      name: "Aditya",
      active: true,
      password: { create: createPassword("password") },
      roles: {
        connect: [
          { scope_name: { scope: "platform", name: "superadmin" } },
          { scope_name: { scope: "platform", name: "user" } },
        ],
      },
    },
  });
  console.timeEnd("🐨 Created superadmin user");

  const { starterPriceId, starterPlanDbId, starterPriceDbId } =
    await createPlansAndPrices();

  if (
    starterPriceId &&
    starterPlanDbId &&
    starterPriceDbId &&
    process.env.DODO_PAYMENTS_API_KEY
  ) {
    try {
      console.time("✨ Creating superadmin Dodo customer...");
      const customer = await getOrCreateCustomer(
        superadminUser.email,
        superadminUser.name as string
      );
      console.log(`Using Dodo Customer: ${customer.customer_id}`);

      superadminUser = await prisma.user.update({
        where: { id: superadminUser.id },
        data: { customerId: customer.customer_id },
        select: { id: true, email: true, name: true, username: true },
      });
      console.timeEnd("✨ Created superadmin Dodo customer...");
    } catch (error) {
      console.warn(
        `Skipping Dodo customer creation (${error instanceof Error ? error.message : "error"}).`
      );
    }
  }

  console.time("🌱 Creating users...");

  const plan = await prisma.plan.findFirst({
    where: { planID: PLANS.STARTER },
  });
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
          interval: price.interval,
          status: "active",
          currentPeriodStart: new Date(),
          currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });
    }
  }
  console.timeEnd("✅ Created 10 users.");

  console.time("🏢 Creating single-organisation memberships...");
  // Demo shared workspace — superadminUser is single Admin/Owner; first user joins as Member (2 / 3 free seats).
  const demoOrganisation = await createOrganisationWithOwner({
    name: "One Piece Demo Org",
    slug: "one-piece-demo",
    supportEmail: "support@example.com",
    ownerUserId: superadminUser.id,
    maxSeats: PRICING_PLANS[PLANS.FREE].maxSeats,
    trialEndsAt: getDefaultTrialEndDate(),
    setAsPrimary: true,
  });

  const { ownerRole, memberRole } =
    await ensureOrganisationRolesForOrganisation(demoOrganisation.id);

  if (createdUsers[0]) {
    await prisma.organisationMember.create({
      data: {
        organisationId: demoOrganisation.id,
        userId: createdUsers[0].id,
        roleId: memberRole.id,
      },
    });
    await prisma.user.update({
      where: { id: createdUsers[0].id },
      data: { organisationId: demoOrganisation.id },
    });
  }

  // Remaining seeded users each receive their own single personal organisation (Free 3-seat, 15-day trial).
  for (const user of createdUsers.slice(1)) {
    await ensureUserHasOrganisation(user);
  }

  console.log(
    `🏢 Seeded organisation /organisation/${demoOrganisation.slug} with tenant roles ${ORG_ROLE_OWNER}/${ORG_ROLE_MEMBER} (owner role id ${ownerRole.id.slice(0, 6)}…)`
  );
  console.timeEnd("🏢 Creating single-organisation memberships...");

  console.time("🏥 Creating Harbor Health clinic...");
  await ensureClinicTypes();
  const harborClinic = await upsertClinicProfile({
    organisationId: demoOrganisation.id,
    name: "Harbor Health Clinic",
    clinicType: "General Clinic",
    email: "hello@harbor.example.com",
    phone: "555-0140",
    address: "128 Harbor Avenue, Portland",
    website: "https://harbor.example.com",
  });
  const harborLogo = await readFile(
    path.join(process.cwd(), "public/clinic/harbor-health-logo.jpg")
  );
  const harborHero = await readFile(
    path.join(process.cwd(), "public/clinic/harbor-health-hero.jpg")
  );
  await prisma.clinic.update({
    where: { id: harborClinic.id },
    data: {
      heroBytes: harborHero,
      heroContentType: "image/jpeg",
      landingHeadline: "Care that stays with you",
      landingSummary:
        "Harbor Health Clinic sees patients at 128 Harbor Avenue in Portland. Book a visit, review your journey file, and keep clinic updates in one place.",
      logoBytes: harborLogo,
      logoContentType: "image/jpeg",
      onboardingDone: true,
      themeAccent: "#f4efe6",
      themePrimary: "#0f6b5c",
      website: "https://harbor.example.com",
    },
  });
  await prisma.organisation.update({
    where: { id: demoOrganisation.id },
    data: { maxSeats: 10 },
  });
  await ensureOrganisationRolesForOrganisation(demoOrganisation.id);
  await seedClinicStaff(demoOrganisation.id);
  await ensureWaiverTemplate(demoOrganisation.id);
  console.timeEnd("🏥 Creating Harbor Health clinic...");

  console.timeEnd("🌱 Database has been seeded");
}

const CLINIC_STAFF = [
  {
    username: "receptionist",
    name: "Rita Reception",
    email: "receptionist@harbor.example.com",
    roleName: ORG_ROLE_RECEPTIONIST,
  },
  {
    username: "compounder",
    name: "Casey Compounder",
    email: "compounder@harbor.example.com",
    roleName: ORG_ROLE_COMPOUNDER,
  },
  {
    username: "junior_doctor",
    name: "Jules Junior",
    email: "junior.doctor@harbor.example.com",
    roleName: ORG_ROLE_JUNIOR_DOCTOR,
  },
  {
    username: "senior_doctor",
    name: "Sam Senior",
    email: "senior.doctor@harbor.example.com",
    roleName: ORG_ROLE_SENIOR_DOCTOR,
  },
] as const;

async function seedClinicStaff(organisationId: string) {
  const roles = await prisma.role.findMany({
    where: {
      organisationId,
      name: { in: CLINIC_STAFF.map((staff) => staff.roleName) },
    },
    select: { id: true, name: true },
  });

  await Promise.all(
    CLINIC_STAFF.map(async (staff) => {
      const role = roles.find((item) => item.name === staff.roleName);
      if (!role) {
        throw new Error(`Missing clinic role ${staff.roleName}`);
      }
      const user = await prisma.user.upsert({
        where: { username: staff.username },
        update: {
          active: true,
          organisationId,
          name: staff.name,
          email: staff.email,
        },
        create: {
          username: staff.username,
          name: staff.name,
          email: staff.email,
          active: true,
          organisationId,
          password: { create: createPassword("password") },
          roles: {
            connect: { scope_name: { scope: "platform", name: "user" } },
          },
        },
        select: { id: true },
      });
      await prisma.organisationMember.upsert({
        where: { userId: user.id },
        update: { organisationId, roleId: role.id },
        create: {
          userId: user.id,
          organisationId,
          roleId: role.id,
        },
      });
    })
  );
}

seed()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
