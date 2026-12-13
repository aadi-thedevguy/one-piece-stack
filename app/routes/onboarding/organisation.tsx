import { getFormProps, getInputProps, useForm } from "@conform-to/react";
import { getZodConstraint, parseWithZod } from "@conform-to/zod";
import type { SEOHandle } from "@nasa-gcn/remix-seo";
import { Building2, UserPlus } from "lucide-react";
import { data, Form, redirect } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { z } from "zod";
import { ErrorList, Field } from "~/components/layout/forms";
import { StatusButton } from "~/components/layout/status-button";
import { trackEvent } from "~/lib/analytics.server";
import { requireUserId } from "~/lib/auth/auth.server";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import {
  createOrganisationWithOwner,
  findActivePendingInviteForEmail,
  slugifyOrganisationName,
} from "~/lib/organisation.server";
import { redirectWithToast } from "~/lib/toast.server";
import { useIsPending } from "~/lib/utils";
import {
  CreateOrganisationSchema,
  ORG_SLUG_REGEX,
} from "~/lib/validations/organisation-validation";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/organisation";

export const handle: SEOHandle = {
  getSitemapEntries: () => null,
};

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

export async function loader({ request }: Route.LoaderArgs) {
  const userId = await requireUserId(request);
  const [membership, user] = await Promise.all([
    prisma.organisationMember.findUnique({
      where: { userId },
      select: { organisation: { select: { slug: true } } },
    }),
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true },
    }),
  ]);

  if (membership) {
    throw redirect(`/organisation/${membership.organisation.slug}/dashboard`);
  }

  const pendingInvite = await findActivePendingInviteForEmail(user.email);
  if (pendingInvite) {
    throw redirect(`/invites/${pendingInvite.token}`);
  }

  return data({});
}

export async function action({ request }: Route.ActionArgs) {
  const userId = await requireUserId(request);
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true },
  });

  const [existingMembership, pendingInvite] = await Promise.all([
    prisma.organisationMember.findUnique({
      where: { userId },
      select: { organisation: { select: { slug: true } } },
    }),
    findActivePendingInviteForEmail(user.email),
  ]);

  if (existingMembership) {
    return redirect(
      `/organisation/${existingMembership.organisation.slug}/dashboard`
    );
  }

  if (pendingInvite) {
    return redirectWithToast(`/invites/${pendingInvite.token}`, {
      type: "error",
      title: "Pending invitation found",
      description:
        "Invited users must join their invited organisation instead of creating a personal one.",
    });
  }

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
      error instanceof Error &&
      error.message === "USER_ALREADY_HAS_ORGANISATION"
    ) {
      return redirect("/organisation");
    }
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

  await trackEvent({
    type: "organisation.created",
    userId,
    organisationId: organisation.id,
    userRole: "owner",
  });

  return redirectWithToast(`/organisation/${organisation.slug}/dashboard`, {
    type: "success",
    title: "Organisation created",
    description: `${organisation.name} is ready on a 15-day Free Trial (3 seats).`,
  });
}

export const meta: Route.MetaFunction = () => [
  { title: "Create Organisation | One Piece App" },
];

export default function OrganisationOnboardingRoute({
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
          Set up your organisation
        </h1>
        <p className="text-muted-foreground">
          Each user belongs to a single organisation. New workspaces start on a
          15-day Free Trial with 3 seats.
        </p>
      </div>

      <section className="mb-10 rounded-lg border border-dashed p-5 text-muted-foreground text-sm">
        <p className="flex items-center gap-2 font-medium text-foreground">
          <UserPlus className="h-4 w-4" />
          Have an invite?
        </p>
        <p className="mt-1">
          Open the invite link from your email to join your organisation.
          Invited users cannot create a separate personal workspace.
        </p>
      </section>

      <section className="space-y-6 rounded-lg border bg-muted/30 p-6">
        <div>
          <h2 className="font-semibold text-xl">Create organisation</h2>
          <p className="mt-1 text-muted-foreground text-sm">
            You become the single Owner automatically with custom roles and a
            15-day Free Trial (3 seats).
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
