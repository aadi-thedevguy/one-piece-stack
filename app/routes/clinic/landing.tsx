import { Form, Link, redirect, useLoaderData } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { HoneypotInputs } from "remix-utils/honeypot/react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { requireClinicOwner } from "~/lib/clinic.server";
import { readClinicImage } from "~/lib/clinic-brand.server";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import { checkHoneypot } from "~/lib/honeypot.server";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/landing";

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export async function loader({ request }: Route.LoaderArgs) {
  const membership = await requireClinicOwner(request);
  const clinic = await prisma.clinic.findUniqueOrThrow({
    where: { id: membership.clinic.id },
    select: {
      landingHeadline: true,
      landingSummary: true,
      themeAccent: true,
      themePrimary: true,
      website: true,
      heroBytes: true,
      organisation: { select: { name: true, slug: true } },
    },
  });
  return {
    clinicName: clinic.organisation.name,
    hasHero: Boolean(clinic.heroBytes),
    headline: clinic.landingHeadline ?? "",
    publicPath: `/clinics/${clinic.organisation.slug}`,
    summary: clinic.landingSummary ?? "",
    themeAccent: clinic.themeAccent,
    themePrimary: clinic.themePrimary,
    website: clinic.website ?? "",
  };
}

export async function action({ request }: Route.ActionArgs) {
  const membership = await requireClinicOwner(request);
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  checkHoneypot(formData);

  const themePrimary = String(formData.get("themePrimary") || "");
  const themeAccent = String(formData.get("themeAccent") || "");
  const website = String(formData.get("website") || "").trim();
  if (!(HEX_COLOR.test(themePrimary) && HEX_COLOR.test(themeAccent))) {
    return { error: "Use six-digit hex colors, such as #0f6b5c." };
  }
  if (website && !URL.canParse(website)) {
    return {
      error: "Enter a full website URL, such as https://clinic.example.com.",
    };
  }

  const hero = formData.get("heroImage");
  let heroImage:
    | { bytes: Uint8Array<ArrayBuffer>; contentType: string }
    | undefined;
  if (hero instanceof File && hero.size > 0) {
    try {
      heroImage = await readClinicImage(hero, "hero");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Could not save the hero image.";
      return { error: message };
    }
  }

  await prisma.clinic.update({
    where: { id: membership.clinic.id },
    data: {
      landingHeadline: String(formData.get("headline") || "").trim() || null,
      landingSummary: String(formData.get("summary") || "").trim() || null,
      themeAccent,
      themePrimary,
      website: website || null,
      ...(heroImage
        ? {
            heroBytes: heroImage.bytes,
            heroContentType: heroImage.contentType,
          }
        : {}),
    },
  });
  return redirect("/clinic/landing");
}

export const meta = () => [{ title: "Clinic landing page — CareFlow" }];

export default function ClinicLandingEditorRoute({
  actionData,
}: Route.ComponentProps) {
  const loaderData = useLoaderData<typeof loader>();
  return (
    <main className="container mx-auto grid max-w-3xl gap-6 py-10">
      <div>
        <p className="text-muted-foreground text-sm">CareFlow</p>
        <h1 className="font-bold text-3xl">Public landing page</h1>
        <p className="mt-2 text-muted-foreground">
          Patients open{" "}
          <Link className="underline" to={loaderData.publicPath}>
            {loaderData.publicPath}
          </Link>
          . This page can move to the clinic domain later.
        </p>
      </div>
      {actionData && "error" in actionData ? (
        <p className="text-destructive text-sm" role="alert">
          {actionData.error}
        </p>
      ) : null}
      <Form
        className="grid gap-4 rounded-xl border bg-card p-5"
        encType="multipart/form-data"
        method="post"
      >
        <AuthenticityTokenInput />
        <HoneypotInputs />
        <div className="grid gap-2">
          <Label htmlFor="headline">Headline</Label>
          <Input
            defaultValue={loaderData.headline}
            id="headline"
            name="headline"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="summary">Page summary</Label>
          <Textarea
            defaultValue={loaderData.summary}
            id="summary"
            name="summary"
            rows={4}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="website">Website</Label>
          <Input
            defaultValue={loaderData.website}
            id="website"
            name="website"
            type="url"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="themePrimary">Primary color</Label>
            <Input
              defaultValue={loaderData.themePrimary}
              id="themePrimary"
              name="themePrimary"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="themeAccent">Accent color</Label>
            <Input
              defaultValue={loaderData.themeAccent}
              id="themeAccent"
              name="themeAccent"
            />
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="heroImage">Hero image</Label>
          <Input
            accept="image/png,image/jpeg"
            id="heroImage"
            name="heroImage"
            type="file"
          />
          {loaderData.hasHero ? (
            <p className="text-muted-foreground text-sm">
              A hero image is already saved for {loaderData.clinicName}.
            </p>
          ) : null}
        </div>
        <Button className="clinic-action" type="submit">
          Save landing page
        </Button>
      </Form>
    </main>
  );
}
