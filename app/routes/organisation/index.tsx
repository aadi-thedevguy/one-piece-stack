import { redirect } from "react-router";
import { userIsSuperadmin } from "~/lib/analytics.server";
import { requireUserId } from "~/lib/auth/auth.server";
import { prisma } from "~/lib/db.server";
import { findActivePendingInviteForEmail } from "~/lib/organisation.server";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/index";

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

export async function loader({ request }: Route.LoaderArgs) {
  const userId = await requireUserId(request);
  const membership = await prisma.organisationMember.findUnique({
    where: { userId },
    select: { organisation: { select: { slug: true } } },
  });

  if (membership) {
    throw redirect(`/organisation/${membership.organisation.slug}/dashboard`);
  }

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true },
  });

  const pendingInvite = await findActivePendingInviteForEmail(user.email);
  if (pendingInvite) {
    throw redirect(`/invites/${pendingInvite.token}`);
  }

  if (await userIsSuperadmin(userId)) {
    throw redirect("/superadmin/organizations");
  }

  throw redirect("/onboarding/organisation");
}

export default function OrganisationRootRedirect() {
  return null;
}
