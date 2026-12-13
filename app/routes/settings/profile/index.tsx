import { getFormProps, getInputProps, useForm } from "@conform-to/react";
import { getZodConstraint, parseWithZod } from "@conform-to/zod";
import { invariantResponse } from "@epic-web/invariant";
import type { SEOHandle } from "@nasa-gcn/remix-seo";
import {
  Camera,
  CircleUser,
  Link2,
  Lock,
  Mail,
  MoreHorizontal,
  Trash2,
  Unlock,
} from "lucide-react";
import { Img } from "openimg/react";
import { data, Form, Link, useFetcher } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { z } from "zod";
import { ErrorList, Field } from "~/components/layout/forms";
import { StatusButton } from "~/components/layout/status-button";
import { buttonVariants } from "~/components/ui/button";
import {
  adminPlaceholderAvatar,
  deleteDataActionIntent,
  placeholderAvatar,
  profileUpdateActionIntent,
  sessionKey,
  signOutOfSessionsActionIntent,
} from "~/constants/keys";
import { userIdContext } from "~/context";
import { requireUserId } from "~/lib/auth/auth.server";
import { authSessionStorage } from "~/lib/auth/session.server";
import { cache } from "~/lib/cache.server";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import { ORG_ROLE_OWNER } from "~/lib/organisation";
import { cancelSubscription } from "~/lib/payment.server";
import { redirectWithToast } from "~/lib/toast.server";
import { deleteProfileImage } from "~/lib/upload.server";
import { cn, getUserImgSrc, useDoubleCheck, useIsPending } from "~/lib/utils";
import { NameSchema, UsernameSchema } from "~/lib/validations/user-validation";
import type { Route } from "./+types";
import { twoFAVerificationType } from "./two-factor/_layout";

export const handle: SEOHandle = {
  getSitemapEntries: () => null,
};

const ProfileFormSchema = z.object({
  name: NameSchema.nullable().default(null),
  username: UsernameSchema,
});

export async function loader({ context }: Route.LoaderArgs) {
  const userId = context.get(userIdContext) as string;
  invariantResponse(Boolean(userId), "Unauthorized", { status: 401 });
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      username: true,
      email: true,
      image: {
        select: { objectKey: true },
      },
      roles: {
        select: {
          name: true,
        },
      },
      organisationMemberships: {
        select: {
          role: { select: { name: true } },
        },
      },
      _count: {
        select: {
          sessions: {
            where: {
              expirationDate: { gt: new Date() },
            },
          },
        },
      },
    },
  });
  const isAdmin = user.roles.some((role) => role.name === "superadmin");

  const [twoFactorVerification, password] = await Promise.all([
    prisma.verification.findUnique({
      select: { id: true },
      where: { target_type: { type: twoFAVerificationType, target: userId } },
    }),
    prisma.password.findUnique({
      select: { userId: true },
      where: { userId },
    }),
  ]);

  return {
    user,
    isAdmin,
    ownsOrganisation: user.organisationMemberships.some(
      (membership) => membership.role.name === ORG_ROLE_OWNER
    ),
    hasPassword: Boolean(password),
    isTwoFactorEnabled: Boolean(twoFactorVerification),
  };
}

interface ProfileActionArgs {
  formData: FormData;
  request: Request;
  userId: string;
}

export async function action({ request }: Route.ActionArgs) {
  const userId = await requireUserId(request);
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  const intent = formData.get("intent");
  switch (intent) {
    case profileUpdateActionIntent: {
      return profileUpdateAction({ request, userId, formData });
    }
    case signOutOfSessionsActionIntent: {
      return signOutOfSessionsAction({ request, userId, formData });
    }
    case deleteDataActionIntent: {
      return deleteDataAction({ request, userId, formData });
    }
    default: {
      throw new Response(`Invalid intent "${intent}"`, { status: 400 });
    }
  }
}

export default function EditUserProfile({ loaderData }: Route.ComponentProps) {
  return (
    <div className="flex flex-col gap-12">
      <div className="flex justify-center">
        <div className="relative size-52">
          {loaderData.isAdmin && !loaderData.user.image ? (
            <img
              alt={loaderData.user.name ?? loaderData.user.username}
              className="h-full w-full rounded-full object-cover"
              height={832}
              src={adminPlaceholderAvatar}
              width={832}
            />
          ) : (
            <Img
              alt={loaderData.user.name ?? loaderData.user.username}
              className="h-full w-full rounded-full object-cover"
              height={832}
              isAboveFold
              src={getUserImgSrc(loaderData.user.image?.objectKey)}
              width={832}
            />
          )}
          <Link
            aria-label="Change profile photo"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "absolute top-3 -right-3 flex size-10 items-center justify-center rounded-full p-0"
            )}
            preventScrollReset
            title="Change profile photo"
            to="photo"
          >
            <Camera className="h-4 w-4" />
          </Link>
        </div>
      </div>
      <UpdateProfile loaderData={loaderData} />

      <div className="col-span-6 my-6 h-1 border-foreground border-b-[1.5px]" />
      <div className="col-span-full flex flex-col gap-6">
        <div>
          <Link className="flex items-center gap-2" to="change-email">
            <Mail />
            <span>Change email from {loaderData.user.email}</span>
          </Link>
        </div>
        <div>
          <Link className="flex items-center gap-2" to="two-factor">
            {loaderData.isTwoFactorEnabled ? (
              <>
                <Lock />
                <span>2FA is enabled</span>
              </>
            ) : (
              <>
                <Unlock />
                <span>Enable 2FA</span>
              </>
            )}
          </Link>
        </div>
        <div>
          <Link
            className="flex items-center gap-2"
            to={loaderData.hasPassword ? "password" : "password/create"}
          >
            <MoreHorizontal />
            <span>
              {loaderData.hasPassword ? "Change Password" : "Create a Password"}
            </span>
          </Link>
        </div>
        <div>
          <Link className="flex items-center gap-2" to="connections">
            <Link2 />
            <span>Manage connections</span>
          </Link>
        </div>
        <div>
          <Link className="flex items-center gap-2" to="passkeys">
            <Unlock />
            <span>Manage passkeys</span>
          </Link>
        </div>
        <SignOutOfSessions loaderData={loaderData} />
        <DeleteData ownsOrganisation={loaderData.ownsOrganisation} />
      </div>
    </div>
  );
}

async function profileUpdateAction({ userId, formData }: ProfileActionArgs) {
  const submission = await parseWithZod(formData, {
    async: true,
    schema: ProfileFormSchema.superRefine(async ({ username }, ctx) => {
      const existingUsername = await prisma.user.findUnique({
        where: { username },
        select: { id: true },
      });
      if (existingUsername && existingUsername.id !== userId) {
        ctx.addIssue({
          path: ["username"],
          code: z.ZodIssueCode.custom,
          message: "A user already exists with this username",
        });
      }
    }),
  });
  if (submission.status !== "success") {
    return data(
      { result: submission.reply() },
      { status: submission.status === "error" ? 400 : 200 }
    );
  }

  const { username, name } = submission.value;

  await prisma.user.update({
    select: { username: true },
    where: { id: userId },
    data: {
      name,
      username,
    },
  });

  return {
    result: submission.reply(),
  };
}

function UpdateProfile({
  loaderData,
}: {
  loaderData: Route.ComponentProps["loaderData"];
}) {
  const fetcher = useFetcher<typeof profileUpdateAction>();

  const [form, fields] = useForm({
    id: "edit-profile",
    constraint: getZodConstraint(ProfileFormSchema),
    lastResult: fetcher.data?.result,
    onValidate({ formData }) {
      return parseWithZod(formData, { schema: ProfileFormSchema });
    },
    defaultValue: {
      username: loaderData.user.username,
      name: loaderData.user.name,
    },
  });

  return (
    <fetcher.Form method="POST" {...getFormProps(form)}>
      <AuthenticityTokenInput />
      <div className="grid grid-cols-6 gap-x-10">
        <Field
          className="col-span-3"
          errors={fields.username.errors}
          inputProps={getInputProps(fields.username, { type: "text" })}
          labelProps={{
            htmlFor: fields.username.id,
            children: "Username",
          }}
        />
        <Field
          className="col-span-3"
          errors={fields.name.errors}
          inputProps={getInputProps(fields.name, { type: "text" })}
          labelProps={{ htmlFor: fields.name.id, children: "Name" }}
        />
      </div>

      <ErrorList errors={form.errors} id={form.errorId} />

      <div className="mt-8 flex justify-center">
        <StatusButton
          name="intent"
          size="wide"
          status={
            fetcher.state === "idle" ? (form.status ?? "idle") : "pending"
          }
          type="submit"
          value={profileUpdateActionIntent}
        >
          Save changes
        </StatusButton>
      </div>
    </fetcher.Form>
  );
}

async function signOutOfSessionsAction({ request, userId }: ProfileActionArgs) {
  const authSession = await authSessionStorage.getSession(
    request.headers.get("cookie")
  );
  const sessionId = authSession.get(sessionKey);
  invariantResponse(
    sessionId,
    "You must be authenticated to sign out of other sessions"
  );
  await prisma.session.deleteMany({
    where: {
      userId,
      id: { not: sessionId },
    },
  });
  return { status: "success" } as const;
}

function SignOutOfSessions({
  loaderData,
}: {
  loaderData: Route.ComponentProps["loaderData"];
}) {
  const dc = useDoubleCheck();

  const fetcher = useFetcher<typeof signOutOfSessionsAction>();
  const otherSessionsCount = loaderData.user._count.sessions - 1;
  return (
    <div>
      {otherSessionsCount ? (
        <fetcher.Form method="POST">
          <AuthenticityTokenInput />
          <StatusButton
            {...dc.getButtonProps({
              type: "submit",
              name: "intent",
              value: signOutOfSessionsActionIntent,
            })}
            status={
              fetcher.state === "idle"
                ? (fetcher.data?.status ?? "idle")
                : "pending"
            }
            variant={dc.doubleCheck ? "destructive" : "default"}
          >
            <div className="flex items-center gap-2">
              <CircleUser />
              <span>
                {dc.doubleCheck
                  ? "Are you sure?"
                  : `Sign out of ${otherSessionsCount} other sessions`}
              </span>
            </div>
          </StatusButton>
        </fetcher.Form>
      ) : (
        <div className="flex items-center gap-2">
          <CircleUser />
          <span>This is your only session</span>
        </div>
      )}
    </div>
  );
}

async function deleteDataAction({ request, userId }: ProfileActionArgs) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      organisationId: true,
      organisation: {
        select: {
          _count: { select: { members: true } },
        },
      },
      image: { select: { objectKey: true } },
      subscription: { select: { id: true, status: true } },
      organisationMemberships: {
        select: {
          organisationId: true,
          role: { select: { name: true } },
          organisation: {
            select: {
              _count: { select: { members: true } },
            },
          },
        },
      },
    },
  });

  invariantResponse(user, "User not found", { status: 404 });

  const orgIdsToDelete = new Set<string>();
  for (const membership of user.organisationMemberships) {
    if (
      membership.role.name === ORG_ROLE_OWNER ||
      membership.organisation._count.members <= 1
    ) {
      orgIdsToDelete.add(membership.organisationId);
    }
  }
  if (
    user.organisationId &&
    user.organisation &&
    user.organisation._count.members <= 1
  ) {
    orgIdsToDelete.add(user.organisationId);
  }

  if (
    user.subscription &&
    (user.subscription.status === "active" ||
      user.subscription.status === "trialing")
  ) {
    try {
      await cancelSubscription(user.subscription.id);
    } catch {
      // Do not block account deletion if billing provider request fails.
    }
  }

  await prisma.$transaction(async (tx) => {
    if (orgIdsToDelete.size > 0) {
      await tx.organisation.deleteMany({
        where: { id: { in: [...orgIdsToDelete] } },
      });
    }
    await tx.user.delete({ where: { id: userId } });
  });

  if (
    user.image?.objectKey &&
    user.image.objectKey !== placeholderAvatar &&
    user.image.objectKey !== adminPlaceholderAvatar
  ) {
    try {
      await deleteProfileImage(user.image.objectKey);
    } catch {
      // Ignore storage cleanup errors after user deletion.
    }
  }

  await cache.delete(`user-notes:${userId}`);

  const authSession = await authSessionStorage.getSession(
    request.headers.get("cookie")
  );

  return redirectWithToast(
    "/",
    {
      type: "success",
      title: "Account deleted",
      description:
        orgIdsToDelete.size > 0
          ? "Your account and organisation have been deleted."
          : "Your account has been deleted.",
    },
    {
      headers: {
        "set-cookie": await authSessionStorage.destroySession(authSession),
      },
    }
  );
}

function DeleteData({ ownsOrganisation }: { ownsOrganisation: boolean }) {
  const dc = useDoubleCheck();
  const isPending = useIsPending({
    formAction: "/settings/profile",
  });

  return (
    <div className="space-y-2 border-destructive/30 border-t pt-6">
      <Form method="POST">
        <AuthenticityTokenInput />
        <StatusButton
          {...dc.getButtonProps({
            type: "submit",
            name: "intent",
            value: deleteDataActionIntent,
          })}
          status={isPending ? "pending" : "idle"}
          variant="destructive"
        >
          <div className="flex items-center gap-1">
            <Trash2 aria-hidden="true" className="h-4 w-4" />
            <span>
              {dc.doubleCheck
                ? "Are you sure you want to delete your account?"
                : "Delete all your data"}
            </span>
          </div>
        </StatusButton>
      </Form>
      {ownsOrganisation ? (
        <p className="text-muted-foreground text-xs">
          Deleting your account will permanently delete your organisation and
          workspace data as well.
        </p>
      ) : null}
    </div>
  );
}
