import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { trackEvent } from "~/lib/analytics.server";
import { getOrganisationBillingStateByOrgId } from "~/lib/billing.server";
import { prisma } from "~/lib/db.server";
import { getOrganisationSeatSummary, ORG_ROLE_OWNER } from "~/lib/organisation";
import {
  activePendingInviteWhere,
  expireStaleOrganisationInvites,
  ORG_PERMISSION_ENTITIES,
} from "~/lib/organisation.server";
import {
  assertMcpOrgOwner,
  assertMcpPermission,
  assertMcpSuperadmin,
  McpAuthError,
} from "../auth";
import type { McpAuthContext, RegisterToolsOptions } from "../types";

const getOrganisationSchema = z.object({
  organisationId: z.string().cuid().optional(),
  slug: z.string().min(1).max(80).optional(),
});

const listOrganisationsSchema = z.object({
  limit: z.number().int().min(1).max(100).optional().default(20),
  cursor: z.string().cuid().optional(),
  search: z.string().min(1).max(100).optional(),
});

const orgScopedSchema = z.object({
  organisationId: z.string().cuid().optional(),
});

const updateOrganisationSchema = z.object({
  organisationId: z.string().cuid().optional(),
  name: z.string().trim().min(2).max(80),
});

function textResult(payload: unknown, isError = false): CallToolResult {
  return {
    content: [
      { type: "text" as const, text: JSON.stringify(payload, null, 2) },
    ],
    isError,
  };
}

function errorResult(message: string): CallToolResult {
  return textResult({ error: message }, true);
}

function resolveTargetOrgId(
  auth: McpAuthContext,
  requestedOrgId?: string
): string {
  if (auth.isSuperadmin && requestedOrgId) {
    return requestedOrgId;
  }
  if (!auth.organisationId) {
    throw new McpAuthError("Caller does not belong to an organisation", 403);
  }
  return auth.organisationId;
}

async function resolveOrganisationLookupId(
  auth: McpAuthContext,
  args: z.infer<typeof getOrganisationSchema>
): Promise<string | null> {
  if (auth.isSuperadmin && (args.organisationId || args.slug)) {
    const matched = await prisma.organisation.findFirst({
      where: args.organisationId
        ? { id: args.organisationId }
        : { slug: args.slug },
      select: { id: true },
    });
    return matched?.id ?? null;
  }
  return auth.organisationId;
}

async function fetchOrganisationPayload(
  auth: McpAuthContext,
  targetOrgId: string
) {
  await expireStaleOrganisationInvites(targetOrgId);
  const [organisation, memberCount, pendingInviteCount, billingState] =
    await Promise.all([
      prisma.organisation.findUnique({
        where: { id: targetOrgId },
        select: {
          id: true,
          name: true,
          slug: true,
          maxSeats: true,
          trialEndsAt: true,
          createdAt: true,
        },
      }),
      prisma.organisationMember.count({
        where: { organisationId: targetOrgId },
      }),
      prisma.organisationInvite.count({
        where: activePendingInviteWhere(targetOrgId),
      }),
      getOrganisationBillingStateByOrgId(targetOrgId),
    ]);

  if (!organisation) {
    return null;
  }

  const seats = getOrganisationSeatSummary({
    memberCount,
    pendingInviteCount,
    maxSeats: billingState?.maxSeats ?? organisation.maxSeats,
  });

  const yourRole =
    targetOrgId === auth.organisationId
      ? auth.organisationRoleName
      : auth.isSuperadmin
        ? "superadmin"
        : null;

  return {
    ...organisation,
    yourRole,
    seats,
    billing: billingState
      ? {
          status: billingState.status,
          planName: billingState.planName,
          isPaid: billingState.isPaid,
          isTrial: billingState.isTrial,
          isExpired: billingState.isExpired,
          daysRemaining: billingState.daysRemaining,
          maxSeats: billingState.maxSeats,
        }
      : null,
  };
}

export function registerOrganisationTools(
  server: McpServer,
  options: RegisterToolsOptions
): void {
  const { auth } = options;

  if (auth.organisationId || options.isSuperadmin) {
    server.registerTool(
      "get_organisation",
      {
        title: "Get organisation",
        description:
          "Get organisation details, seat usage, and active plan/trial status for your organisation (superadmin may pass organisationId or slug).",
        inputSchema: getOrganisationSchema.shape,
      },
      async (args, _extra) => {
        try {
          const parsed = getOrganisationSchema.parse(args);
          const targetOrgId = await resolveOrganisationLookupId(auth, parsed);
          if (!targetOrgId) {
            return errorResult("Organisation not found");
          }

          const organisation = await fetchOrganisationPayload(
            auth,
            targetOrgId
          );
          if (!organisation) return errorResult("Organisation not found");

          return textResult({ organisation });
        } catch (error) {
          return mapToolError(error);
        }
      }
    );
  }

  if (options.isSuperadmin) {
    server.registerTool(
      "list_organisations",
      {
        title: "List organisations",
        description:
          "Superadmin only. List all organisations with owner, plan/trial status, and member count.",
        inputSchema: listOrganisationsSchema.shape,
      },
      async (args, _extra) => {
        try {
          assertMcpSuperadmin(auth);
          const { limit, cursor, search } = listOrganisationsSchema.parse(args);
          const organisations = await prisma.organisation.findMany({
            where: search
              ? {
                  OR: [
                    { name: { contains: search, mode: "insensitive" } },
                    { slug: { contains: search, mode: "insensitive" } },
                  ],
                }
              : undefined,
            select: {
              id: true,
              name: true,
              slug: true,
              maxSeats: true,
              trialEndsAt: true,
              createdAt: true,
              _count: { select: { members: true } },
              members: {
                where: { role: { name: ORG_ROLE_OWNER } },
                take: 1,
                select: {
                  user: { select: { id: true, email: true, username: true } },
                },
              },
            },
            orderBy: { createdAt: "desc" },
            take: limit,
            ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
          });

          return textResult({
            organisations: organisations.map((org) => ({
              id: org.id,
              name: org.name,
              slug: org.slug,
              maxSeats: org.maxSeats,
              trialEndsAt: org.trialEndsAt?.toISOString() ?? null,
              createdAt: org.createdAt.toISOString(),
              memberCount: org._count.members,
              owner: org.members[0]?.user ?? null,
            })),
            nextCursor: organisations.at(-1)?.id ?? null,
          });
        } catch (error) {
          return mapToolError(error);
        }
      }
    );
  }

  if (
    options.isSuperadmin ||
    options.isOrgOwner ||
    options.hasPermission("read:invite")
  ) {
    server.registerTool(
      "list_organisation_invites",
      {
        title: "List pending organisation invites",
        description:
          "List active pending invites for your organisation (requires read:invite permission; never returns invite tokens).",
        inputSchema: orgScopedSchema.shape,
      },
      async (args, _extra) => {
        try {
          assertMcpPermission(auth, "read:invite");
          const { organisationId: requestedOrgId } =
            orgScopedSchema.parse(args);
          const organisationId = resolveTargetOrgId(auth, requestedOrgId);
          await expireStaleOrganisationInvites(organisationId);

          const invites = await prisma.organisationInvite.findMany({
            where: activePendingInviteWhere(organisationId),
            select: {
              id: true,
              email: true,
              expiresAt: true,
              createdAt: true,
              role: { select: { id: true, name: true } },
            },
            orderBy: { createdAt: "desc" },
          });

          return textResult({ invites });
        } catch (error) {
          return mapToolError(error);
        }
      }
    );
  }

  if (
    options.isSuperadmin ||
    options.isOrgOwner ||
    options.hasPermission("read:role")
  ) {
    server.registerTool(
      "list_organisation_roles",
      {
        title: "List organisation roles",
        description:
          "List tenant-scoped roles and permissions for your organisation (requires read:role permission).",
        inputSchema: orgScopedSchema.shape,
      },
      async (args, _extra) => {
        try {
          assertMcpPermission(auth, "read:role");
          const { organisationId: requestedOrgId } =
            orgScopedSchema.parse(args);
          const organisationId = resolveTargetOrgId(auth, requestedOrgId);

          const roles = await prisma.role.findMany({
            where: { organisationId, scope: organisationId },
            select: {
              id: true,
              name: true,
              description: true,
              permissions: {
                where: { entity: { in: [...ORG_PERMISSION_ENTITIES] } },
                select: { action: true, entity: true, access: true },
              },
              _count: { select: { organisationMembers: true } },
            },
            orderBy: { createdAt: "asc" },
          });

          return textResult({
            roles: roles.map((role) => ({
              id: role.id,
              name: role.name,
              description: role.description,
              memberCount: role._count.organisationMembers,
              permissions: role.permissions.map(
                (p) => `${p.action}:${p.entity}:${p.access}`
              ),
            })),
          });
        } catch (error) {
          return mapToolError(error);
        }
      }
    );
  }

  if (options.isSuperadmin || options.isOrgOwner) {
    server.registerTool(
      "update_organisation",
      {
        title: "Update organisation name",
        description:
          "Organisation Owner or Superadmin only. Update the organisation display name.",
        inputSchema: updateOrganisationSchema.shape,
      },
      async (args, _extra) => {
        try {
          assertMcpOrgOwner(auth);
          const { organisationId: requestedOrgId, name } =
            updateOrganisationSchema.parse(args);
          const organisationId = resolveTargetOrgId(auth, requestedOrgId);

          const updated = await prisma.organisation.update({
            where: { id: organisationId },
            data: { name },
            select: { id: true, name: true, slug: true, updatedAt: true },
          });

          await trackEvent({
            type: "organisation.updated",
            userId: auth.userId,
            organisationId: updated.id,
            metadata: { name: updated.name, via: "mcp" },
          });

          return textResult({ organisation: updated });
        } catch (error) {
          return mapToolError(error);
        }
      }
    );
  }
}

function mapToolError(error: unknown): CallToolResult {
  if (error instanceof McpAuthError) {
    return errorResult(error.message);
  }
  if (error instanceof z.ZodError) {
    return errorResult(error.issues.map((issue) => issue.message).join("; "));
  }
  return errorResult("Request failed");
}
