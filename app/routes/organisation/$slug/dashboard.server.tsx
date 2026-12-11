import { parseWithZod } from "@conform-to/zod";
import { invariantResponse } from "@epic-web/invariant";
import { data } from "react-router";
import { z } from "zod";
import { OrganisationInviteEmail } from "~/components/mails/organisation-invite-email";
import {
  membershipHasOrgPermission,
  type OrganisationMemberContext,
  requireOrgPermission,
} from "~/lib/auth/organisation.server";
import { prisma } from "~/lib/db.server";
import { sendEmail } from "~/lib/email.server";
import {
  getOrganisationSeatSummary,
  ORG_ROLE_OWNER,
  ORG_SYSTEM_ROLES,
} from "~/lib/organisation";
import {
  activePendingInviteWhere,
  createOrganisationInviteToken,
  expireStaleOrganisationInvites,
  getOrganisationInviteExpiry,
} from "~/lib/organisation.server";
import { redirectWithToast } from "~/lib/toast.server";
import { getDomainUrl } from "~/lib/utils";
import { EmailSchema } from "~/lib/validations/user-validation";

export const InviteMemberSchema = z.object({
  intent: z.literal("invite-member"),
  email: EmailSchema,
  roleId: z.string().min(1, { message: "Role is required" }),
});

export const ChangeMemberRoleSchema = z.object({
  intent: z.literal("change-member-role"),
  memberId: z.string().min(1),
  roleId: z.string().min(1),
});

export const RevokeInviteSchema = z.object({
  intent: z.literal("revoke-invite"),
  inviteId: z.string().min(1),
});

export const ToggleRolePermissionSchema = z.object({
  intent: z.literal("toggle-role-permission"),
  roleId: z.string().min(1),
  permissionId: z.string().min(1),
  enabled: z.enum(["true", "false"]),
});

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

  const submission = await parseWithZod(formData, {
    schema: InviteMemberSchema.superRefine(async (value, ctx) => {
      const role = await prisma.role.findFirst({
        where: {
          id: value.roleId,
          organisationId: context.organisation.id,
          scope: context.organisation.id,
          name: { in: [...ORG_SYSTEM_ROLES] },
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
      }

      // Soft seat gate for future billing: only when maxSeats is configured.
      // Exclude active pending invites for the same email since re-inviting replaces them.
      if (context.organisation.maxSeats !== null) {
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
          maxSeats: context.organisation.maxSeats,
        });
        if (seats.isAtCapacity) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["email"],
            message:
              "All seats are in use. Increase max seats or revoke a pending invite.",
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
      name: { in: [...ORG_SYSTEM_ROLES] },
    },
    select: { id: true, name: true },
  });

  if (role.name === ORG_ROLE_OWNER) {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Cannot invite as owner",
      description: "Promote an existing member to owner instead.",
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
            organisationId: context.organisation.id,
            user: { email: { equals: normalizedEmail, mode: "insensitive" } },
          },
          select: { id: true },
        });
        if (existingMember) {
          throw new Error("ALREADY_MEMBER");
        }

        if (context.organisation.maxSeats !== null) {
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
            maxSeats: context.organisation.maxSeats,
          });
          if (seats.isAtCapacity) {
            throw new Error("AT_CAPACITY");
          }
        }

        // Replace any prior pending invites for this email atomically inside the tx.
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
    if (error instanceof Error && error.message === "AT_CAPACITY") {
      return data(
        {
          result: submission.reply({
            fieldErrors: {
              email: [
                "All seats are in use. Increase max seats or revoke a pending invite.",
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
      (error.code === "P2034" || error.code === "P2002")
    ) {
      return redirectWithToast(`/organisation/${slug}/dashboard`, {
        type: "error",
        title: "Could not send invite",
        description: "Try again — another invite update may have just landed.",
      });
    }
    throw error;
  }

  const inviteUrl = `${getDomainUrl(request)}/invites/${token}`;
  const emailResult = await sendEmail({
    to: normalizedEmail,
    subject: `Join ${context.organisation.name} on One Piece App`,
    react: (
      <OrganisationInviteEmail
        inviterName={inviter.name || inviter.username}
        inviteUrl={inviteUrl}
        organisationName={context.organisation.name}
        roleName={role.name}
      />
    ),
  });

  if (emailResult.status !== "success") {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Invite created, email failed",
      description: emailResult.error.message,
    });
  }

  return redirectWithToast(`/organisation/${slug}/dashboard`, {
    type: "success",
    title: "Invite sent",
    description: `Invitation emailed to ${normalizedEmail}.`,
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

  const actorIsOwner = context.membership.role.name === ORG_ROLE_OWNER;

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
      name: { in: [...ORG_SYSTEM_ROLES] },
    },
    select: { id: true, name: true },
  });
  invariantResponse(role, "Role not found", { status: 404 });

  // Only owners may grant or remove the owner role.
  if (
    (role.name === ORG_ROLE_OWNER || member.role.name === ORG_ROLE_OWNER) &&
    !actorIsOwner
  ) {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Owner required",
      description: "Only an organisation owner can change owner roles.",
    });
  }

  try {
    await prisma.$transaction(
      async (tx) => {
        if (
          member.role.name === ORG_ROLE_OWNER &&
          role.name !== ORG_ROLE_OWNER
        ) {
          const ownerCount = await tx.organisationMember.count({
            where: {
              organisationId: context.organisation.id,
              role: { name: ORG_ROLE_OWNER },
            },
          });
          if (ownerCount <= 1) {
            throw new Error("LAST_OWNER");
          }
        }

        await tx.organisationMember.update({
          where: { id: member.id },
          data: { roleId: role.id },
        });
      },
      { isolationLevel: "Serializable" }
    );
  } catch (error) {
    if (error instanceof Error && error.message === "LAST_OWNER") {
      return redirectWithToast(`/organisation/${slug}/dashboard`, {
        type: "error",
        title: "Cannot demote last owner",
        description: "Promote another owner first.",
      });
    }
    // Concurrent demotions under Serializable may conflict (Prisma P2034).
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2034"
    ) {
      return redirectWithToast(`/organisation/${slug}/dashboard`, {
        type: "error",
        title: "Could not update role",
        description: "Try again — another owner change may have just landed.",
      });
    }
    throw error;
  }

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
  await requireOrgPermission(request, slug, "delete:invite");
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
      organisation: { slug },
      status: "pending",
    },
    select: { id: true },
  });
  invariantResponse(invite, "Invite not found", { status: 404 });

  await prisma.organisationInvite.update({
    where: { id: invite.id },
    data: { status: "revoked", pendingEmail: null },
  });

  return redirectWithToast(`/organisation/${slug}/dashboard`, {
    type: "success",
    title: "Invite revoked",
    description: "The pending invite was revoked.",
  });
}

export async function toggleRolePermissionAction({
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
    schema: ToggleRolePermissionSchema,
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
      name: { in: [...ORG_SYSTEM_ROLES] },
    },
    select: { id: true, name: true },
  });
  invariantResponse(role, "Role not found", { status: 404 });

  // Only owners may edit owner role permissions within this organisation.
  if (
    role.name === ORG_ROLE_OWNER &&
    context.membership.role.name !== ORG_ROLE_OWNER
  ) {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Owner required",
      description: "Only an organisation owner can change owner permissions.",
    });
  }

  const permission = await prisma.permission.findFirst({
    where: {
      id: submission.value.permissionId,
      entity: { in: ["organisation", "member", "role", "invite"] },
      access: "any",
    },
    select: { id: true, action: true, entity: true },
  });
  invariantResponse(permission, "Permission not found", { status: 404 });

  if (
    role.name === ORG_ROLE_OWNER &&
    submission.value.enabled === "false" &&
    permission.entity === "role" &&
    (permission.action === "read" || permission.action === "update")
  ) {
    return redirectWithToast(`/organisation/${slug}/dashboard`, {
      type: "error",
      title: "Core permission locked",
      description:
        "Owner must retain read:role and update:role so role management cannot be locked out.",
    });
  }

  if (submission.value.enabled === "true") {
    await prisma.role.update({
      where: { id: role.id },
      data: {
        permissions: { connect: { id: permission.id } },
      },
    });
  } else {
    await prisma.role.update({
      where: { id: role.id },
      data: {
        permissions: { disconnect: { id: permission.id } },
      },
    });
  }

  return redirectWithToast(`/organisation/${slug}/dashboard`, {
    type: "success",
    title: "Permissions updated",
    description: `${role.name} permissions saved.`,
  });
}

export function getOrganisationCapabilityFlags(
  membership: OrganisationMemberContext["membership"]
) {
  return {
    canDeleteInvite: membershipHasOrgPermission(membership, "delete:invite"),
    canInvite: membershipHasOrgPermission(membership, "create:invite"),
    canManageRoles: membershipHasOrgPermission(membership, "update:role"),
    canUpdateMember: membershipHasOrgPermission(membership, "update:member"),
    canReadMembers: membershipHasOrgPermission(membership, "read:member"),
    canReadInvites: membershipHasOrgPermission(membership, "read:invite"),
    canReadRoles: membershipHasOrgPermission(membership, "read:role"),
  };
}
