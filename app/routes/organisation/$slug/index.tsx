import { invariantResponse } from "@epic-web/invariant";
import type { SEOHandle } from "@nasa-gcn/remix-seo";
import { redirect } from "react-router";
import { requireOrgMember } from "~/lib/auth/organisation.server";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/index";

export const handle: SEOHandle = {
  getSitemapEntries: () => null,
};

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

export async function loader({ request, params }: Route.LoaderArgs) {
  const slug = params.slug;
  invariantResponse(slug, "Organisation slug required", { status: 400 });
  await requireOrgMember(request, slug);
  throw redirect(`/organisation/${slug}/dashboard`);
}

export default function OrganisationIndexRoute() {
  return null;
}
