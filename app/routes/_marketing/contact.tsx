import {
  getFormProps,
  getInputProps,
  getTextareaProps,
  useForm,
} from "@conform-to/react";
import { getZodConstraint, parseWithZod } from "@conform-to/zod";
import type { SEOHandle } from "@nasa-gcn/remix-seo";
import { ArrowLeftIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { data, Form, Link } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { HoneypotInputs } from "remix-utils/honeypot/react";
import { z } from "zod";
import { GeneralErrorBoundary } from "~/components/layout/error-boundary";
import { ErrorList, Field, TextareaField } from "~/components/layout/forms";
import { StatusButton } from "~/components/layout/status-button";
import { ContactEmail } from "~/components/mails/contact-email";
import { buttonVariants } from "~/components/ui/button";
import { validateCSRF } from "~/lib/csrf.server.js";
import { sendEmail } from "~/lib/email.server";
import { checkHoneypot } from "~/lib/honeypot.server";
import { resolveSupportEmail } from "~/lib/support-email.server";
import { createToastHeaders } from "~/lib/toast.server";
import { cn, useIsPending } from "~/lib/utils";
import { EmailSchema, NameSchema } from "~/lib/validations/user-validation";
import type { Route } from "./+types/contact.ts";

export const handle: SEOHandle = {
  getSitemapEntries: () => [{ route: "/contact", priority: 0.5 }],
};

const ISSUE_MIN_LENGTH = 10;
const ISSUE_MAX_LENGTH = 5000;

const ContactFormSchema = z.object({
  name: NameSchema,
  email: EmailSchema,
  issue: z
    .string({ message: "Issue is required" })
    .trim()
    .min(ISSUE_MIN_LENGTH, { message: "Issue is too short" })
    .max(ISSUE_MAX_LENGTH, { message: "Issue is too long" }),
});

export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  checkHoneypot(formData);

  const submission = parseWithZod(formData, { schema: ContactFormSchema });

  if (submission.status !== "success") {
    return data(
      { result: submission.reply() },
      { status: submission.status === "error" ? 400 : 200 }
    );
  }

  const { name, email, issue } = submission.value;
  const supportEmail = await resolveSupportEmail();

  const response = await sendEmail({
    to: supportEmail,
    subject: `Customer query from ${name}`,
    replyTo: email,
    react: <ContactEmail email={email} issue={issue} name={name} />,
  });

  if (response.status === "success") {
    return data(
      {
        result: submission.reply({ resetForm: true }),
        resetKey: Date.now(),
      },
      {
        headers: await createToastHeaders({
          type: "success",
          title: "Message sent",
          description: "Thanks for reaching out. We'll get back to you soon.",
        }),
      }
    );
  }

  return data(
    {
      result: submission.reply({
        formErrors: [response.error.message],
      }),
    },
    { status: 500 }
  );
}

export const meta: Route.MetaFunction = () => [
  { title: "Contact Us | One Piece App" },
  {
    name: "description",
    content: "Get in touch with One Piece App support.",
  },
];

export default function ContactRoute({ actionData }: Route.ComponentProps) {
  const isPending = useIsPending();
  const formRef = useRef<HTMLFormElement>(null);
  const [form, fields] = useForm({
    id: "contact-form",
    constraint: getZodConstraint(ContactFormSchema),
    lastResult: actionData?.result,
    onValidate({ formData }: { formData: FormData }) {
      return parseWithZod(formData, { schema: ContactFormSchema });
    },
    shouldRevalidate: "onBlur",
  });

  useEffect(() => {
    if (actionData && "resetKey" in actionData && actionData.resetKey) {
      formRef.current?.reset();
    }
  }, [actionData]);

  return (
    <main className="flex-1 grow">
      <Link className={cn(buttonVariants({ variant: "link" }), "mt-6")} to="/">
        <ArrowLeftIcon className="size-4" />
        <span>Go Back</span>
      </Link>
      <div className="container pt-8 pb-32">
        <div className="mx-auto max-w-lg text-center">
          <h1 className="text-h1">Contact Us</h1>
          <p className="mt-3 text-body-md text-muted-foreground">
            Have a question or issue? Send us a message and we&apos;ll respond
            as soon as we can.
          </p>
        </div>
        <div className="mx-auto mt-16 min-w-full max-w-sm sm:min-w-92">
          <Form method="POST" ref={formRef} {...getFormProps(form)}>
            <AuthenticityTokenInput />
            <HoneypotInputs />
            <Field
              errors={fields.name.errors}
              inputProps={{
                autoComplete: "name",
                autoFocus: true,
                ...getInputProps(fields.name, { type: "text" }),
              }}
              labelProps={{
                htmlFor: fields.name.id,
                children: "Name",
              }}
            />
            <Field
              errors={fields.email.errors}
              inputProps={{
                autoComplete: "email",
                ...getInputProps(fields.email, { type: "email" }),
              }}
              labelProps={{
                htmlFor: fields.email.id,
                children: "Email",
              }}
            />
            <TextareaField
              errors={fields.issue.errors}
              labelProps={{
                htmlFor: fields.issue.id,
                children: "Issue",
              }}
              textareaProps={{
                ...getTextareaProps(fields.issue),
                rows: 6,
              }}
            />
            <ErrorList errors={form.errors} id={form.errorId} />
            <div className="mt-6">
              <StatusButton
                className="w-full"
                disabled={isPending}
                status={isPending ? "pending" : (form.status ?? "idle")}
                type="submit"
              >
                Send message
              </StatusButton>
            </div>
          </Form>
        </div>
      </div>
    </main>
  );
}

export function ErrorBoundary() {
  return <GeneralErrorBoundary />;
}
