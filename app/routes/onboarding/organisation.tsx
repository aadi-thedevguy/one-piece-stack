import { getFormProps, getInputProps, useForm } from "@conform-to/react";
import { getZodConstraint, parseWithZod } from "@conform-to/zod";
import type { SEOHandle } from "@nasa-gcn/remix-seo";
import { Building2, UserPlus } from "lucide-react";
import { data, Form, Link } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { z } from "zod";
import { ErrorList, Field } from "~/components/layout/forms";
import { StatusButton } from "~/components/layout/status-button";
import { OrganisationRoleBadge } from "~/components/organisation/role-badge";
import { Button } from "~/components/ui/button";
import { requireUserId } from "~/lib/auth/auth.server";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import {
  createOrganisationWithOwner,
  slugifyOrganisationName,
} from "~/lib/organisation.server";
import { redirectWithToast } from "~/lib/toast.server";
import { useIsPending } from "~/lib/utils";
import { EmailSchema } from "~/lib/validations/user-validation";
import { requireUserMiddleware } from "~/middleware.server";
import type { Route } from "./+types/organisation";

export const handle: SEOHandle = {
  getSitemapEntries: () => null,
};

export const middleware = [requireUserMiddleware];

const ORG_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const CreateOrganisationSchema = z.object({
  intent: z.literal("create"),
  name: z
    .string({ message: "Organisation name is required" })
    .trim()
    .min(2, { message: "Name is too short" })
    .max(80, { message: "Name is too long" }),
  // Blank input is "" from the form; treat it like missing so we can derive from name.
  slug: z
    .union([
      z.literal(""),
      z
        .string()
        .trim()
        .min(2, { message: "Slug is too short" })
        .max(48, { message: "Slug is too long" })
        .regex(ORG_SLUG_REGEX, {
          message: "Use lowercase letters, numbers, and hyphens",
        }),
    ])
    .optional(),
  supportEmail: EmailSchema.optional().or(z.literal("")),
});

export async function loader({ request }: Route.LoaderArgs) {
  const userId = await requireUserId(request);
  const memberships = await prisma.organisationMember.findMany({
    where: { userId },
    select: {
      id: true,
      role: { select: { name: true } },
      organisation: {
        select: { id: true, name: true, slug: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return data({ memberships });
}

export async function action({ request }: Route.ActionArgs) {
  const userId = await requireUserId(request);
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  const submission = await parseWithZod(formData, {
    schema: CreateOrganisationSchema.superRefine(async (value, ctx) => {
      const slug =
        value.slug && value.slug.length > 0
          ? value.slug
          : slugifyOrganisationName(value.name);
      if (!slug || slug.length < 2 || !ORG_SLUG_REGEX.test(slug)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["name"],
          message: "Could not derive a valid slug from the name",
        });
        return;
      }
      const existing = await prisma.organisation.findUnique({
        where: { slug },
        select: { id: true },
      });
      if (existing) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["slug"],
          message: "That organisation slug is already taken",
        });
      }
    }),
    async: true,
  });

  if (submission.status !== "success") {
    return data(
      { result: submission.reply() },
      { status: submission.status === "error" ? 400 : 200 }
    );
  }

  const slug =
    submission.value.slug && submission.value.slug.length > 0
      ? submission.value.slug
      : slugifyOrganisationName(submission.value.name);

  let organisation: Awaited<ReturnType<typeof createOrganisationWithOwner>>;
  try {
    organisation = await createOrganisationWithOwner({
      name: submission.value.name,
      slug,
      supportEmail: submission.value.supportEmail || null,
      ownerUserId: userId,
      setAsPrimary: true,
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return data(
        {
          result: submission.reply({
            fieldErrors: { slug: ["That organisation slug is already taken"] },
          }),
        },
        { status: 400 }
      );
    }
    throw error;
  }

  // Prefer the newly created workspace as the user's primary organisation.
  await prisma.user.update({
    where: { id: userId },
    data: { organisationId: organisation.id },
  });

  return redirectWithToast(`/organisation/${organisation.slug}/dashboard`, {
    type: "success",
    title: "Organisation created",
    description: `${organisation.name} is ready. Invite your team when you are.`,
  });
}

export const meta: Route.MetaFunction = () => [
  { title: "Organisation Onboarding | One Piece App" },
];

export default function OrganisationOnboardingRoute({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const isPending = useIsPending();
  const [form, fields] = useForm({
    id: "create-organisation-form",
    constraint: getZodConstraint(CreateOrganisationSchema),
    lastResult: actionData?.result,
    onValidate({ formData }) {
      return parseWithZod(formData, { schema: CreateOrganisationSchema });
    },
    shouldRevalidate: "onBlur",
    defaultValue: {
      intent: "create",
      name: "",
      slug: "",
      supportEmail: "",
    },
  });

  return (
    <div className="container mx-auto max-w-3xl py-16">
      <div className="mb-10 space-y-3">
        <div className="flex items-center gap-2 text-muted-foreground text-sm">
          <Building2 className="h-4 w-4" />
          <span>Organisation onboarding</span>
        </div>
        <h1 className="font-bold text-3xl tracking-tight">
          Organisations ready day one
        </h1>
        <p className="text-muted-foreground">
          Create a workspace, invite teammates, and manage Owner / Admin /
          Member roles without inventing tenancy from scratch.
        </p>
      </div>

      {loaderData.memberships.length > 0 ? (
        <section className="mb-12 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-xl">Your organisations</h2>
            <span className="text-muted-foreground text-sm">
              {loaderData.memberships.length} workspace
              {loaderData.memberships.length === 1 ? "" : "s"}
            </span>
          </div>
          <ul className="divide-y rounded-lg border">
            {loaderData.memberships.map((membership) => (
              <li
                className="flex items-center justify-between gap-4 px-4 py-4"
                key={membership.id}
              >
                <div className="space-y-1">
                  <p className="font-medium">{membership.organisation.name}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-muted-foreground text-sm">
                      {membership.organisation.slug}
                    </span>
                    <OrganisationRoleBadge roleName={membership.role.name} />
                  </div>
                </div>
                <Button asChild>
                  <Link
                    to={`/organisation/${membership.organisation.slug}/dashboard`}
                  >
                    Open
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="mb-10 rounded-lg border border-dashed p-5 text-muted-foreground text-sm">
          <p className="flex items-center gap-2 font-medium text-foreground">
            <UserPlus className="h-4 w-4" />
            Have an invite?
          </p>
          <p className="mt-1">
            Open the invite link from your email to join an existing
            organisation as Admin or Member.
          </p>
        </section>
      )}

      <section className="space-y-6 rounded-lg border bg-muted/30 p-6">
        <div>
          <h2 className="font-semibold text-xl">Create organisation</h2>
          <p className="mt-1 text-muted-foreground text-sm">
            You become the Owner automatically, with Admin and Member roles
            ready for invites.
          </p>
        </div>
        <Form method="POST" {...getFormProps(form)} className="space-y-2">
          <AuthenticityTokenInput />
          <input name="intent" type="hidden" value="create" />
          <Field
            errors={fields.name.errors}
            inputProps={{
              ...getInputProps(fields.name, { type: "text" }),
              autoComplete: "organization",
            }}
            labelProps={{ htmlFor: fields.name.id, children: "Name" }}
          />
          <Field
            errors={fields.slug.errors}
            inputProps={{
              ...getInputProps(fields.slug, { type: "text" }),
              placeholder: "optional-custom-slug",
            }}
            labelProps={{
              htmlFor: fields.slug.id,
              children: "Slug (optional)",
            }}
          />
          <Field
            errors={fields.supportEmail.errors}
            inputProps={{
              ...getInputProps(fields.supportEmail, { type: "email" }),
              placeholder: "support@example.com",
            }}
            labelProps={{
              htmlFor: fields.supportEmail.id,
              children: "Support email (optional)",
            }}
          />
          <ErrorList errors={form.errors} id={form.errorId} />
          <StatusButton
            className="w-full"
            disabled={isPending}
            status={isPending ? "pending" : (form.status ?? "idle")}
            type="submit"
          >
            Create organisation
          </StatusButton>
        </Form>
      </section>
    </div>
  );
}
