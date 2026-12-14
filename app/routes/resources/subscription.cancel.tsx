import { invariantResponse } from "@epic-web/invariant";
import type { ActionFunctionArgs } from "react-router";
import { userIsSuperadmin } from "~/lib/analytics.server";
import { requireUserId } from "~/lib/auth/auth.server";
import { getOwnedOrganisationForUser } from "~/lib/auth/organisation.server";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import { cancelSubscription } from "~/lib/payment.server";
import { redirectWithToast } from "~/lib/toast.server";
import { getReferrerRoute } from "~/lib/utils";

export async function action({ request }: ActionFunctionArgs) {
  const userId = await requireUserId(request);
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  const targetUserId = (formData.get("userId") as string) || userId;

  const returnTo = getReferrerRoute(request);

  const [isSuperadmin, ownedOrg] = await Promise.all([
    userIsSuperadmin(userId),
    getOwnedOrganisationForUser(userId),
  ]);

  invariantResponse(
    isSuperadmin || Boolean(ownedOrg),
    "Only an organisation Owner or admin can cancel a subscription.",
    { status: 403 }
  );

  let cancelledBy = isSuperadmin ? "superadmin" : "owner";
  if (targetUserId !== userId && !isSuperadmin) {
    const targetMember = ownedOrg
      ? await prisma.organisationMember.findUnique({
          where: { userId: targetUserId },
          select: { organisationId: true },
        })
      : null;
    const canManageMember =
      Boolean(ownedOrg) &&
      targetMember?.organisationId === ownedOrg?.organisation.id;
    invariantResponse(canManageMember, "Forbidden", { status: 403 });
    cancelledBy = "owner";
  }

  const subscription = await prisma.subscription.findUnique({
    where: { userId: targetUserId },
  });

  if (!subscription) {
    return redirectWithToast(returnTo, {
      type: "error",
      title: "Error",
      description: "No active subscription found.",
    });
  }

  await prisma.subscription.update({
    where: { id: subscription.id },
    data: {
      cancelledBy,
    },
  });

  await cancelSubscription(subscription.id);

  return redirectWithToast(returnTo, {
    type: "success",
    title: "Success",
    description: "Subscription cancellation initiated.",
  });
}
