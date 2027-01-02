import { parseWithZod } from "@conform-to/zod";
import { invariantResponse } from "@epic-web/invariant";
import { data } from "react-router";
import { z } from "zod";
import { OrganisationInviteEmail } from "~/components/mails/organisation-invite-email";
import { trackEvent } from "~/lib/analytics.server";
import {
  createApiToken,
  deleteApiToken,
  revokeApiToken,
  updateApiTokenExpiry,
} from "~/lib/auth/api-token.server";
import {
  contextHasOrgPermission,
  type OrganisationMemberContext,
  requireOrgMember,
  requireOrgPermission,
} from "~/lib/auth/organisation.server";
import { getOrganisationBillingStateByOrgId } from "~/lib/billing.server";
import { prisma } from "~/lib/db.server";
import { sendEmail } from "~/lib/email.server";
import {
  getOrganisationSeatSummary,
  isOrgSystemRole,
  ORG_ROLE_OWNER,
} from "~/lib/organisation";
import {
  activePendingInviteWhere,
  createOrganisationInviteToken,
  expireStaleOrganisationInvites,
  getOrganisationInviteExpiry,
  ORG_PERMISSION_ENTITIES,
} from "~/lib/organisation.server";
import { redirectWithToast } from "~/lib/toast.server";
import { deleteUserAndAssociatedData } from "~/lib/user-deletion.server";
import { getDomainUrl } from "~/lib/utils";
import {
  ChangeMemberRoleSchema,
  CreateApiTokenSchema,
  CreateOrganisationRoleSchema,
  DeleteApiTokenSchema,
  DeleteMemberDataSchema,
  DeleteOrganisationRoleSchema,
  InviteMemberSchema,
  RevokeApiTokenSchema,
  RevokeInviteSchema,
  UpdateApiTokenExpirySchema,
  UpdateOrganisationSchema,
  UpdateRolePermissionsSchema,
} from "~/lib/validations/organisation-validation";

export async function inviteMemberAction({
  request,
  slug,
  formData,
}: {
  request: Request;
  slug: string;
  formData: FormData;
}) {
  const context = await requireOrgPermission(request, slug, "create:invite");
  await expireStaleOrganisationInvites(context.organisation.id);
  const billingState = await getOrganisationBillingStateByOrgId(
    context.organisation.id
  );
  const effectiveMaxSeats =
    billingState?.maxSeats ?? context.organisation.maxSeats;

  const submission = await parseWithZod(formData, {
    schema: InviteMemberSchema.superRefine(async (value, ctx) => {
      const role = await prisma.role.findFirst({
        where: {
          id: value.roleId,
          organisationId: context.organisation.id,
          scope: context.organisation.id,
        },
        select: { id: true, name: true },
      });
      if (!role) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["roleId"],
          message: "Role not found",
        });
        return;
      }

      if (role.name === ORG_ROLE_OWNER) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["roleId"],
          message: "Only one Owner is allowed per organisation.",
        });
        return;
      }

      const existingMember = await prisma.organisationMember.findFirst({
        where: {
          organisationId: context.organisation.id,
          user: { email: { equals: value.email, mode: "insensitive" } },
        },
        select: { id: true },
      });
      if (existingMember) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["email"],
          message: "That user is already a member",
        });
        return;
      }

      const existingOtherOrgMember = await prisma.organisationMember.findFirst({
        where: {
          organisationId: { not: context.organisation.id },
          user: { email: { equals: value.email, mode: "insensitive" } },
        },
        select: { id: true },
      });
      if (existingOtherOrgMember) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["email"],
          message: "That user already belongs to another organisation.",
        });
        return;
      }

      if (effectiveMaxSeats !== null) {
        const [memberCount, pendingInviteCount] = await Promise.all([
          prisma.organisationMember.count({
            where: { organisationId: context.organisation.id },
          }),
          prisma.organisationInvite.count({
            where: {
              ...activePendingInviteWhere(context.organisation.id),
              NOT: { email: { equals: value.email, mode: "insensitive" } },
            },
          }),
        ]);
        const seats = getOrganisationSeatSummary({
          memberCount,
          pendingInviteCount,
          maxSeats: effectiveMaxSeats,
        });
        if (seats.isAtCapacity) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["email"],
            message:
              "All plan seats are in use. Upgrade your plan or revoke a pending invite.",
          });
        }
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

  const role = await prisma.role.findFirstOrThrow({
    where: {
      id: submission.value.roleId,
      organisationId: context.organisation.id,
      scope: context.organisation.id,
    },
    select: { id: true, name: true },
  });

  if (role.name === ORG_ROLE_OWNER) {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Cannot invite as owner",
      description: "An organisation can only have one Owner.",
    });
  }

  const inviter = await prisma.user.findUniqueOrThrow({
    where: { id: context.userId },
    select: { name: true, username: true },
  });

  const normalizedEmail = submission.value.email.trim().toLowerCase();
  const token = createOrganisationInviteToken();

  try {
    await prisma.$transaction(
      async (tx) => {
        await expireStaleOrganisationInvites(context.organisation.id, tx);

        const existingMember = await tx.organisationMember.findFirst({
          where: {
            user: { email: { equals: normalizedEmail, mode: "insensitive" } },
          },
          select: { organisationId: true },
        });
        if (existingMember?.organisationId === context.organisation.id) {
          throw new Error("ALREADY_MEMBER");
        }
        if (existingMember) {
          throw new Error("OTHER_ORG_MEMBER");
        }

        if (effectiveMaxSeats !== null) {
          const [memberCount, pendingInviteCount] = await Promise.all([
            tx.organisationMember.count({
              where: { organisationId: context.organisation.id },
            }),
            tx.organisationInvite.count({
              where: {
                ...activePendingInviteWhere(context.organisation.id),
                NOT: {
                  email: { equals: normalizedEmail, mode: "insensitive" },
                },
              },
            }),
          ]);
          const seats = getOrganisationSeatSummary({
            memberCount,
            pendingInviteCount,
            maxSeats: effectiveMaxSeats,
          });
          if (seats.isAtCapacity) {
            throw new Error("AT_CAPACITY");
          }
        }

        await tx.organisationInvite.updateMany({
          where: {
            organisationId: context.organisation.id,
            email: { equals: normalizedEmail, mode: "insensitive" },
            status: "pending",
          },
          data: { status: "revoked", pendingEmail: null },
        });

        await tx.organisationInvite.create({
          data: {
            email: normalizedEmail,
            pendingEmail: normalizedEmail,
            token,
            organisationId: context.organisation.id,
            roleId: role.id,
            invitedById: context.userId,
            expiresAt: getOrganisationInviteExpiry(),
            status: "pending",
          },
        });
      },
      { isolationLevel: "Serializable" }
    );
  } catch (error) {
    if (error instanceof Error && error.message === "ALREADY_MEMBER") {
      return data(
        {
          result: submission.reply({
            fieldErrors: { email: ["That user is already a member"] },
          }),
        },
        { status: 400 }
      );
    }
    if (error instanceof Error && error.message === "OTHER_ORG_MEMBER") {
      return data(
        {
          result: submission.reply({
            fieldErrors: {
              email: ["That user already belongs to another organisation."],
            },
          }),
        },
        { status: 400 }
      );
    }
    if (error instanceof Error && error.message === "AT_CAPACITY") {
      return data(
        {
          result: submission.reply({
            fieldErrors: {
              email: [
                "All plan seats are in use. Upgrade your plan or revoke a pending invite.",
              ],
            },
          }),
        },
        { status: 400 }
      );
    }
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2034"
    ) {
      return redirectWithToast(`/organisation/${slug}/dashboard`, {
        type: "error",
        title: "Could not send invite",
        description: "Another seat change happened concurrently. Please retry.",
      });
    }
    throw error;
  }

  const inviteUrl = `${getDomainUrl(request)}/invites/${token}`;
  const response = await sendEmail({
    to: normalizedEmail,
    subject: `You were invited to join ${context.organisation.name}`,
    react: (
      <OrganisationInviteEmail
        inviterName={inviter.name || inviter.username}
        inviteUrl={inviteUrl}
        organisationName={context.organisation.name}
        roleName={role.name}
      />
    ),
  });

  await trackEvent({
    type: "organisation.invite.sent",
    userId: context.userId,
    organisationId: context.organisation.id,
    metadata: { email: normalizedEmail, role: role.name },
  });

  if (response.status !== "success") {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "message",
      title: "Invite saved",
      description: `Share this link manually: ${inviteUrl}`,
    });
  }

  return redirectWithToast(`/organisation/${slug}/dashboard`, {
    type: "success",
    title: "Invite sent",
    description: `Invited ${normalizedEmail}.`,
  });
}

export async function changeMemberRoleAction({
  request,
  slug,
  formData,
}: {
  request: Request;
  slug: string;
  formData: FormData;
}) {
  const context = await requireOrgPermission(request, slug, "update:member");
  const submission = parseWithZod(formData, {
    schema: ChangeMemberRoleSchema,
  });
  if (submission.status !== "success") {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Invalid role change",
      description: "Could not update member role.",
    });
  }

  const member = await prisma.organisationMember.findFirst({
    where: {
      id: submission.value.memberId,
      organisationId: context.organisation.id,
    },
    select: {
      id: true,
      role: { select: { name: true } },
    },
  });
  invariantResponse(member, "Member not found", { status: 404 });

  const role = await prisma.role.findFirst({
    where: {
      id: submission.value.roleId,
      organisationId: context.organisation.id,
      scope: context.organisation.id,
    },
    select: { id: true, name: true },
  });
  invariantResponse(role, "Role not found", { status: 404 });

  // Single Owner per organisation: cannot demote the owner or grant a 2nd owner.
  if (member.role.name === ORG_ROLE_OWNER || role.name === ORG_ROLE_OWNER) {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Single Owner rule",
      description:
        "Each organisation has exactly one Owner who cannot be reassigned here.",
    });
  }

  await prisma.organisationMember.update({
    where: { id: member.id },
    data: { roleId: role.id },
  });

  await trackEvent({
    type: "organisation.member.role_updated",
    userId: context.userId,
    organisationId: context.organisation.id,
    metadata: { memberId: member.id, newRole: role.name },
  });

  return redirectWithToast(`/organisation/${slug}/dashboard`, {
    type: "success",
    title: "Role updated",
    description: `Member role set to ${role.name}.`,
  });
}

export async function revokeInviteAction({
  request,
  slug,
  formData,
}: {
  request: Request;
  slug: string;
  formData: FormData;
}) {
  const context = await requireOrgPermission(request, slug, "delete:invite");
  const submission = parseWithZod(formData, { schema: RevokeInviteSchema });
  if (submission.status !== "success") {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Invalid invite",
      description: "Could not revoke invite.",
    });
  }

  const invite = await prisma.organisationInvite.findFirst({
    where: {
      id: submission.value.inviteId,
      organisationId: context.organisation.id,
      status: "pending",
    },
    select: { id: true },
  });
  invariantResponse(invite, "Invite not found", { status: 404 });

  await prisma.organisationInvite.update({
    where: { id: invite.id },
    data: { status: "revoked", pendingEmail: null },
  });

  await trackEvent({
    type: "organisation.invite.revoked",
    userId: context.userId,
    organisationId: context.organisation.id,
    metadata: { inviteId: invite.id },
  });

  return redirectWithToast(`/organisation/${slug}/dashboard`, {
    type: "success",
    title: "Invite revoked",
    description: "The pending invite was revoked.",
  });
}

export async function createRoleAction({
  request,
  slug,
  formData,
}: {
  request: Request;
  slug: string;
  formData: FormData;
}) {
  const context = await requireOrgPermission(request, slug, "create:role");
  const submission = await parseWithZod(formData, {
    schema: CreateOrganisationRoleSchema.superRefine(async (value, ctx) => {
      const existing = await prisma.role.findUnique({
        where: {
          scope_name: { scope: context.organisation.id, name: value.name },
        },
        select: { id: true },
      });
      if (existing) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["name"],
          message: "A role with this name already exists in this organisation.",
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

  const created = await prisma.role.create({
    data: {
      name: submission.value.name,
      description: submission.value.description || "",
      scope: context.organisation.id,
      organisationId: context.organisation.id,
    },
    select: { id: true, name: true },
  });

  await trackEvent({
    type: "organisation.role.created",
    userId: context.userId,
    organisationId: context.organisation.id,
    metadata: { roleId: created.id, roleName: created.name },
  });

  return redirectWithToast(`/organisation/${slug}/dashboard`, {
    type: "success",
    title: "Role created",
    description: `Created role "${created.name}". Assign permissions below.`,
  });
}

export async function deleteRoleAction({
  request,
  slug,
  formData,
}: {
  request: Request;
  slug: string;
  formData: FormData;
}) {
  const context = await requireOrgPermission(request, slug, "delete:role");
  const submission = parseWithZod(formData, {
    schema: DeleteOrganisationRoleSchema,
  });
  if (submission.status !== "success") {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Invalid request",
      description: "Could not delete role.",
    });
  }

  const role = await prisma.role.findFirst({
    where: {
      id: submission.value.roleId,
      organisationId: context.organisation.id,
      scope: context.organisation.id,
    },
    select: {
      id: true,
      name: true,
      _count: {
        select: {
          organisationMembers: true,
          organisationInvites: { where: { status: "pending" } },
        },
      },
    },
  });
  invariantResponse(role, "Role not found", { status: 404 });

  if (isOrgSystemRole(role.name)) {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Protected role",
      description:
        "Built-in Owner, Member, and clinic staff roles cannot be deleted.",
    });
  }

  if (
    role._count.organisationMembers > 0 ||
    role._count.organisationInvites > 0
  ) {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Role in use",
      description:
        "Reassign members and revoke pending invites using this role before deleting it.",
    });
  }

  await prisma.role.delete({ where: { id: role.id } });

  await trackEvent({
    type: "organisation.role.deleted",
    userId: context.userId,
    organisationId: context.organisation.id,
    metadata: { roleId: role.id, roleName: role.name },
  });

  return redirectWithToast(`/organisation/${slug}/dashboard`, {
    type: "success",
    title: "Role deleted",
    description: `Deleted custom role "${role.name}".`,
  });
}

export async function updateRolePermissionsAction({
  request,
  slug,
  formData,
}: {
  request: Request;
  slug: string;
  formData: FormData;
}) {
  const context = await requireOrgPermission(request, slug, "update:role");
  const submission = parseWithZod(formData, {
    schema: UpdateRolePermissionsSchema,
  });
  if (submission.status !== "success") {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Invalid permission change",
      description: "Could not update role permissions.",
    });
  }

  const role = await prisma.role.findFirst({
    where: {
      id: submission.value.roleId,
      organisationId: context.organisation.id,
      scope: context.organisation.id,
    },
    select: { id: true, name: true },
  });
  invariantResponse(role, "Role not found", { status: 404 });

  if (
    role.name === ORG_ROLE_OWNER &&
    !context.isSuperadmin &&
    context.membership?.role.name !== ORG_ROLE_OWNER
  ) {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Owner required",
      description: "Only the organisation Owner can modify Owner permissions.",
    });
  }

  const uniqueRequestedIds = [...new Set(submission.value.permissionIds)];
  const validPermissions = await prisma.permission.findMany({
    where: {
      id: { in: uniqueRequestedIds },
      entity: { in: [...ORG_PERMISSION_ENTITIES] },
    },
    select: { id: true, action: true, entity: true, access: true },
  });

  if (validPermissions.length !== uniqueRequestedIds.length) {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Invalid permission",
      description: "One or more selected permissions are invalid.",
    });
  }

  if (role.name === ORG_ROLE_OWNER) {
    const coreOwnerPermissions = await prisma.permission.findMany({
      where: {
        entity: "role",
        action: { in: ["read", "update"] },
        access: "any",
      },
      select: { id: true },
    });
    const selectedSet = new Set(validPermissions.map((p) => p.id));
    const missingCore = coreOwnerPermissions.some(
      (core) => !selectedSet.has(core.id)
    );
    if (missingCore) {
      return redirectWithToast(`/organisation/${slug}/dashboard`, {
        type: "error",
        title: "Core permission locked",
        description:
          "Owner must retain read:role and update:role so role management cannot be locked out.",
      });
    }
  }

  await prisma.role.update({
    where: { id: role.id },
    data: {
      permissions: {
        set: validPermissions.map((permission) => ({ id: permission.id })),
      },
    },
  });

  await trackEvent({
    type: "organisation.role.permissions_updated",
    userId: context.userId,
    organisationId: context.organisation.id,
    metadata: {
      roleName: role.name,
      permissionCount: validPermissions.length,
    },
  });

  return redirectWithToast(`/organisation/${slug}/dashboard`, {
    type: "success",
    title: "Permissions updated",
    description: `${role.name} permissions saved.`,
  });
}

export async function updateOrganisationAction({
  request,
  slug,
  formData,
}: {
  request: Request;
  slug: string;
  formData: FormData;
}) {
  const context = await requireOrgMember(request, slug);
  const isOwnerOrSuperadmin =
    context.isSuperadmin || context.membership?.role.name === ORG_ROLE_OWNER;
  invariantResponse(
    isOwnerOrSuperadmin,
    "Only the organisation Owner can update organisation settings.",
    { status: 403 }
  );
  const submission = parseWithZod(formData, {
    schema: UpdateOrganisationSchema,
  });
  if (submission.status !== "success") {
    return data(
      { result: submission.reply() },
      { status: submission.status === "error" ? 400 : 200 }
    );
  }

  await prisma.organisation.update({
    where: { id: context.organisation.id },
    data: { name: submission.value.name },
  });

  await trackEvent({
    type: "organisation.updated",
    userId: context.userId,
    organisationId: context.organisation.id,
    metadata: { name: submission.value.name },
  });

  return redirectWithToast(`/organisation/${slug}/dashboard`, {
    type: "success",
    title: "Organisation updated",
    description: `Organisation renamed to ${submission.value.name}.`,
  });
}

export async function deleteMemberDataAction({
  request,
  slug,
  formData,
}: {
  request: Request;
  slug: string;
  formData: FormData;
}) {
  const context = await requireOrgMember(request, slug);
  const isOwnerOrSuperadmin =
    context.isSuperadmin || context.membership?.role.name === ORG_ROLE_OWNER;
  invariantResponse(
    isOwnerOrSuperadmin,
    "Only the organisation Owner can delete member user data.",
    { status: 403 }
  );

  const submission = parseWithZod(formData, {
    schema: DeleteMemberDataSchema,
  });
  if (submission.status !== "success") {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Invalid request",
      description: "Could not delete member data.",
    });
  }

  const member = await prisma.organisationMember.findFirst({
    where: {
      id: submission.value.memberId,
      organisationId: context.organisation.id,
    },
    select: {
      id: true,
      userId: true,
      role: { select: { name: true } },
      user: { select: { email: true, username: true } },
    },
  });
  invariantResponse(member, "Member not found", { status: 404 });

  if (member.role.name === ORG_ROLE_OWNER || member.userId === context.userId) {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Action blocked",
      description: "Cannot delete the organisation Owner here.",
    });
  }

  await deleteUserAndAssociatedData({ userId: member.userId });

  await trackEvent({
    type: "organisation.member.deleted",
    userId: context.userId,
    organisationId: context.organisation.id,
    metadata: {
      deletedUserId: member.userId,
      deletedEmail: member.user.email,
    },
  });

  return redirectWithToast(`/organisation/${slug}/dashboard`, {
    type: "success",
    title: "Member data deleted",
    description: `Deleted ${member.user.email} and all associated user data.`,
  });
}

async function requireApiTokenAccess(
  request: Request,
  slug: string,
  action: "create" | "read" | "update" | "delete"
) {
  const context = await requireOrgMember(request, slug);
  const isOwnerOrSuperadmin =
    context.isSuperadmin || context.membership?.role.name === ORG_ROLE_OWNER;
  const hasPermission =
    isOwnerOrSuperadmin ||
    contextHasOrgPermission(context, `${action}:api_token`);
  invariantResponse(
    hasPermission,
    `Unauthorized: required organisation permission: ${action}:api_token`,
    { status: 403 }
  );
  return context;
}

async function findOrganisationApiToken(
  tokenId: string,
  organisationId: string
) {
  return prisma.apiToken.findFirst({
    where: {
      id: tokenId,
      user: {
        organisationMemberships: {
          some: { organisationId },
        },
      },
    },
    select: {
      id: true,
      name: true,
      userId: true,
      revokedAt: true,
    },
  });
}

export async function createApiTokenAction({
  request,
  slug,
  formData,
}: {
  request: Request;
  slug: string;
  formData: FormData;
}) {
  const context = await requireApiTokenAccess(request, slug, "create");
  const submission = await parseWithZod(formData, {
    schema: CreateApiTokenSchema.superRefine(async (value, ctx) => {
      const targetMembership = await prisma.organisationMember.findFirst({
        where: {
          organisationId: context.organisation.id,
          userId: value.userId,
        },
        select: { id: true },
      });
      if (!targetMembership) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["userId"],
          message: "Selected user is not a member of this organisation",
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

  const targetMembership = await prisma.organisationMember.findFirstOrThrow({
    where: {
      organisationId: context.organisation.id,
      userId: submission.value.userId,
    },
    select: {
      user: {
        select: { id: true, name: true, username: true, email: true },
      },
    },
  });

  const created = await createApiToken({
    userId: targetMembership.user.id,
    name: submission.value.name,
    expiresAt: submission.value.expiresAt,
  });

  await trackEvent({
    type: "organisation.api_token.created",
    userId: context.userId,
    organisationId: context.organisation.id,
    metadata: {
      tokenId: created.id,
      targetUserId: targetMembership.user.id,
      hasExpiry: Boolean(created.expiresAt),
    },
  });

  return data({
    result: submission.reply({ resetForm: true }),
    createdToken: {
      id: created.id,
      name: created.name,
      token: created.token,
      tokenPrefix: created.tokenPrefix,
      expiresAt: created.expiresAt?.toISOString() ?? null,
      user: targetMembership.user,
    },
  });
}

export async function revokeApiTokenAction({
  request,
  slug,
  formData,
}: {
  request: Request;
  slug: string;
  formData: FormData;
}) {
  const context = await requireApiTokenAccess(request, slug, "update");
  const submission = parseWithZod(formData, {
    schema: RevokeApiTokenSchema,
  });
  if (submission.status !== "success") {
    return data({ error: "Invalid revoke request" }, { status: 400 });
  }

  const token = await findOrganisationApiToken(
    submission.value.tokenId,
    context.organisation.id
  );
  invariantResponse(token, "API token not found", { status: 404 });

  await revokeApiToken(token.id, token.userId);

  await trackEvent({
    type: "organisation.api_token.revoked",
    userId: context.userId,
    organisationId: context.organisation.id,
    metadata: { tokenId: token.id, targetUserId: token.userId },
  });

  return data({ status: "revoked" as const, tokenId: token.id });
}

export async function updateApiTokenExpiryAction({
  request,
  slug,
  formData,
}: {
  request: Request;
  slug: string;
  formData: FormData;
}) {
  const context = await requireApiTokenAccess(request, slug, "update");
  const submission = parseWithZod(formData, {
    schema: UpdateApiTokenExpirySchema,
  });
  if (submission.status !== "success") {
    return data(
      { result: submission.reply() },
      { status: submission.status === "error" ? 400 : 200 }
    );
  }

  const token = await findOrganisationApiToken(
    submission.value.tokenId,
    context.organisation.id
  );
  invariantResponse(token, "API token not found", { status: 404 });

  if (token.revokedAt) {
    return data(
      { error: "Cannot change expiry on a revoked token" },
      { status: 400 }
    );
  }

  await updateApiTokenExpiry({
    tokenId: token.id,
    userId: token.userId,
    expiresAt: submission.value.expiresAt,
  });

  await trackEvent({
    type: "organisation.api_token.updated",
    userId: context.userId,
    organisationId: context.organisation.id,
    metadata: {
      tokenId: token.id,
      expiresAt: submission.value.expiresAt?.toISOString() ?? null,
    },
  });

  return data({ status: "updated" as const, tokenId: token.id });
}

export async function deleteApiTokenAction({
  request,
  slug,
  formData,
}: {
  request: Request;
  slug: string;
  formData: FormData;
}) {
  const context = await requireApiTokenAccess(request, slug, "delete");
  const submission = parseWithZod(formData, {
    schema: DeleteApiTokenSchema,
  });
  if (submission.status !== "success") {
    return data({ error: "Invalid delete request" }, { status: 400 });
  }

  const token = await findOrganisationApiToken(
    submission.value.tokenId,
    context.organisation.id
  );
  invariantResponse(token, "API token not found", { status: 404 });

  await deleteApiToken(token.id, token.userId);

  await trackEvent({
    type: "organisation.api_token.deleted",
    userId: context.userId,
    organisationId: context.organisation.id,
    metadata: { tokenId: token.id, targetUserId: token.userId },
  });

  return data({ status: "deleted" as const, tokenId: token.id });
}

export function getOrganisationCapabilityFlags(
  context: OrganisationMemberContext
) {
  const isOwnerOrSuperadmin =
    context.isSuperadmin || context.membership?.role.name === ORG_ROLE_OWNER;

  return {
    canCreateApiToken:
      isOwnerOrSuperadmin ||
      contextHasOrgPermission(context, "create:api_token"),
    canReadApiTokens:
      isOwnerOrSuperadmin || contextHasOrgPermission(context, "read:api_token"),
    canUpdateApiToken:
      isOwnerOrSuperadmin ||
      contextHasOrgPermission(context, "update:api_token"),
    canDeleteApiToken:
      isOwnerOrSuperadmin ||
      contextHasOrgPermission(context, "delete:api_token"),
    canCreateRole: contextHasOrgPermission(context, "create:role"),
    canDeleteInvite: contextHasOrgPermission(context, "delete:invite"),
    canDeleteMemberData: isOwnerOrSuperadmin,
    canDeleteRole: contextHasOrgPermission(context, "delete:role"),
    canInvite: contextHasOrgPermission(context, "create:invite"),
    canManageRoles: contextHasOrgPermission(context, "update:role"),
    canUpdateMember: contextHasOrgPermission(context, "update:member"),
    canUpdateOrganisation: isOwnerOrSuperadmin,
    canReadMembers: contextHasOrgPermission(context, "read:member"),
    canReadInvites: contextHasOrgPermission(context, "read:invite"),
    canReadRoles: contextHasOrgPermission(context, "read:role"),
  };
}
