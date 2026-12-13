import { type MiddlewareFunction, redirect } from "react-router";
import { userIdContext } from "~/context";
import { userIsSuperadmin } from "~/lib/analytics.server";
import { authSessionStorage } from "~/lib/auth/session.server";
import { getOrganisationBillingStateForUser } from "~/lib/billing.server";
import { prisma } from "~/lib/db.server";

export const requireUserMiddleware: MiddlewareFunction = async ({
  request,
  context,
}) => {
  console.log(
    "User middleware triggered...🙋‍♂️🙋‍♂️ on route: ",
    new URL(request.url).pathname
  );
  const cookie = request.headers.get("cookie");
  const session = await authSessionStorage.getSession(cookie);
  const sessionId = session.get("sessionId") as string | undefined;
  if (!sessionId)
    throw redirect(
      `/login?redirectTo=${encodeURIComponent(new URL(request.url).pathname)}`
    );

  const sessionRecord = await prisma.session.findUnique({
    select: { userId: true, expirationDate: true },
    where: { id: sessionId },
  });

  if (!sessionRecord || sessionRecord.expirationDate < new Date()) {
    throw redirect(
      `/login?redirectTo=${encodeURIComponent(new URL(request.url).pathname)}`
    );
  }

  context.set(userIdContext, sessionRecord.userId);
};

/**
 * Redirects an expired-trial organisation's owner and members to /plans.
 * Exempts superadmin users so platform administration stays unblocked.
 */
export const requireActivePlanMiddleware: MiddlewareFunction = async ({
  context,
}) => {
  const userId = context.get(userIdContext) as string | undefined;
  if (!userId) {
    return;
  }

  if (await userIsSuperadmin(userId)) {
    return;
  }

  const billing = await getOrganisationBillingStateForUser(userId);
  if (billing?.isExpired) {
    throw redirect("/plans?trialExpired=1");
  }
};

export const requireAnonymousMiddleware: MiddlewareFunction = async ({
  request,
}) => {
  console.log(
    "Anonymous Middleware triggered...🥷🥷 on route: ",
    new URL(request.url).pathname
  );
  const cookie = request.headers.get("cookie");
  const session = await authSessionStorage.getSession(cookie);
  const sessionId = session.get("sessionId") as string | undefined;
  if (sessionId) throw redirect("/");
};
