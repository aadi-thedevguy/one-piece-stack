import { z } from "zod";
import { EmailSchema } from "~/lib/validations/user-validation";

export const ORG_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ROLE_WHITESPACE_REGEX = /[\s_]+/;
const CUSTOM_ROLE_NAME_REGEX = /^[a-z0-9]+(?:[-_\s][a-z0-9]+)*$/i;

export const RESERVED_ORG_ROLE_NAMES = new Set([
  "owner",
  "member",
  "admin",
  "superadmin",
  "user",
  "org-admin",
]);

export const CreateOrganisationSchema = z.object({
  intent: z.literal("create"),
  name: z
    .string({ message: "Organisation name is required" })
    .trim()
    .min(2, { message: "Name is too short" })
    .max(80, { message: "Name is too long" }),
  // Blank input is "" from the form; treat it like missing so we can derive from name.
  slug: z
    .union([
      z.literal(""),
      z
        .string()
        .trim()
        .min(2, { message: "Slug is too short" })
        .max(48, { message: "Slug is too long" })
        .regex(ORG_SLUG_REGEX, {
          message: "Use lowercase letters, numbers, and hyphens",
        }),
    ])
    .optional(),
  supportEmail: EmailSchema.optional().or(z.literal("")),
});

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

export const UpdateRolePermissionsSchema = z.object({
  intent: z.literal("update-role-permissions"),
  roleId: z.string().min(1),
  permissionIds: z.array(z.string().min(1)).default([]),
});

export const CreateOrganisationRoleSchema = z.object({
  intent: z.literal("create-role"),
  name: z
    .string({ message: "Role name is required" })
    .trim()
    .min(2, { message: "Role name must be at least 2 characters" })
    .max(32, { message: "Role name must be at most 32 characters" })
    .regex(CUSTOM_ROLE_NAME_REGEX, {
      message: "Use letters, numbers, spaces, hyphens, or underscores",
    })
    .transform((value) =>
      value.toLowerCase().trim().replace(ROLE_WHITESPACE_REGEX, "-")
    )
    .refine((value) => !RESERVED_ORG_ROLE_NAMES.has(value), {
      message: "That role name is reserved",
    }),
  description: z
    .string()
    .trim()
    .max(160, { message: "Description must be at most 160 characters" })
    .optional()
    .or(z.literal("")),
});

export const DeleteOrganisationRoleSchema = z.object({
  intent: z.literal("delete-role"),
  roleId: z.string().min(1),
});

export const UpdateOrganisationSchema = z.object({
  intent: z.literal("update-organisation"),
  name: z
    .string({ message: "Organisation name is required" })
    .trim()
    .min(2, { message: "Name is too short" })
    .max(80, { message: "Name is too long" }),
});

export const DeleteMemberDataSchema = z.object({
  intent: z.literal("delete-member-data"),
  memberId: z.string().min(1),
});

const DATE_INPUT_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const OptionalExpiryDateSchema = z
  .union([z.literal(""), z.string().trim()])
  .optional()
  .transform((value, ctx) => {
    if (!value) {
      return null;
    }
    if (!DATE_INPUT_REGEX.test(value)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Use a valid date (YYYY-MM-DD)",
      });
      return z.NEVER;
    }
    const parsed = new Date(`${value}T23:59:59.999Z`);
    if (Number.isNaN(parsed.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid expiry date",
      });
      return z.NEVER;
    }
    if (parsed.getTime() <= Date.now()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Expiry date must be in the future",
      });
      return z.NEVER;
    }
    return parsed;
  });

export const CreateApiTokenSchema = z.object({
  intent: z.literal("create-api-token"),
  name: z
    .string({ message: "Token name is required" })
    .trim()
    .min(2, { message: "Token name must be at least 2 characters" })
    .max(80, { message: "Token name must be at most 80 characters" }),
  userId: z.string().min(1, { message: "Select a member" }),
  expiresAt: OptionalExpiryDateSchema,
});

export const RevokeApiTokenSchema = z.object({
  intent: z.literal("revoke-api-token"),
  tokenId: z.string().min(1),
});

export const UpdateApiTokenExpirySchema = z.object({
  intent: z.literal("update-api-token-expiry"),
  tokenId: z.string().min(1),
  expiresAt: OptionalExpiryDateSchema,
});

export const DeleteApiTokenSchema = z.object({
  intent: z.literal("delete-api-token"),
  tokenId: z.string().min(1),
});
