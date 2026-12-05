import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { Prisma } from "prisma/generated/client";
import { z } from "zod";
import { prisma } from "~/lib/db.server";
import { McpAuthError, mcpAuthHasPermission } from "../auth";
import type { McpAuthContext, RegisterToolsOptions } from "../types";

const listUsersSchema = z.object({
  limit: z.number().int().min(1).max(100).optional().default(20),
  cursor: z.string().cuid().optional(),
  query: z.string().min(1).max(100).optional(),
  organisationId: z.string().cuid().optional(),
});

const getUserSchema = z.object({
  userId: z.string().cuid(),
});

/** Safe fields only — never password, hashes, tokens, or secrets. */
const safeUserSelect = {
  id: true,
  email: true,
  username: true,
  name: true,
  active: true,
  createdAt: true,
  updatedAt: true,
  roles: { where: { scope: "platform" }, select: { name: true } },
  organisationMemberships: {
    take: 1,
    select: {
      organisationId: true,
      organisation: { select: { name: true, slug: true } },
      role: { select: { name: true } },
    },
  },
} as const;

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

function assertCanReadMembers(auth: McpAuthContext): void {
  if (auth.isSuperadmin) {
    return;
  }
  if (
    !(
      auth.organisationId &&
      (auth.isOrgOwner || mcpAuthHasPermission(auth, "read:member"))
    )
  ) {
    throw new McpAuthError(
      "Organisation Owner or read:member permission required",
      403
    );
  }
}

export function registerAdminUserTools(
  server: McpServer,
  options: RegisterToolsOptions
): void {
  const canReadMembers =
    options.isSuperadmin ||
    (Boolean(options.auth.organisationId) &&
      (options.isOrgOwner || options.hasPermission("read:member")));

  if (!canReadMembers) return;

  const { auth } = options;

  server.registerTool(
    "list_users",
    {
      title: "List users",
      description: auth.isSuperadmin
        ? "Superadmin only across platform (optionally filter by organisationId). Returns safe profile fields only."
        : "List users belonging to your organisation (requires Owner or read:member). Returns safe profile fields only.",
      inputSchema: listUsersSchema.shape,
    },
    async (args, _extra) => {
      try {
        assertCanReadMembers(auth);
        const { limit, cursor, query, organisationId } =
          listUsersSchema.parse(args);

        const targetOrgId = auth.isSuperadmin
          ? organisationId
          : (auth.organisationId ?? undefined);

        if (!(auth.isSuperadmin || targetOrgId)) {
          return errorResult("No organisation context for user");
        }

        const where: Prisma.UserWhereInput = {
          ...(targetOrgId
            ? {
                organisationMemberships: {
                  some: { organisationId: targetOrgId },
                },
              }
            : {}),
          ...(query
            ? {
                OR: [
                  { email: { contains: query, mode: "insensitive" } },
                  { username: { contains: query, mode: "insensitive" } },
                  { name: { contains: query, mode: "insensitive" } },
                ],
              }
            : {}),
        };

        const users = await prisma.user.findMany({
          where,
          select: safeUserSelect,
          orderBy: { createdAt: "desc" },
          take: limit,
          ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        });
        return textResult({
          users: users.map(serializeUser),
          nextCursor: users.at(-1)?.id ?? null,
        });
      } catch (error) {
        return mapToolError(error);
      }
    }
  );

  server.registerTool(
    "get_user",
    {
      title: "Get user by id",
      description: auth.isSuperadmin
        ? "Superadmin. Fetch one user by id with safe profile fields only."
        : "Fetch one user belonging to your organisation with safe profile fields only.",
      inputSchema: getUserSchema.shape,
    },
    async (args, _extra) => {
      try {
        assertCanReadMembers(auth);
        const { userId } = getUserSchema.parse(args);

        const user = await prisma.user.findFirst({
          where: {
            id: userId,
            ...(auth.isSuperadmin
              ? {}
              : {
                  organisationMemberships: {
                    some: { organisationId: auth.organisationId ?? "" },
                  },
                }),
          },
          select: safeUserSelect,
        });
        if (!user) return errorResult("User not found");
        return textResult({ user: serializeUser(user) });
      } catch (error) {
        return mapToolError(error);
      }
    }
  );
}

function serializeUser(user: {
  id: string;
  email: string;
  username: string;
  name: string | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
  roles: Array<{ name: string }>;
  organisationMemberships: Array<{
    organisationId: string;
    organisation: { name: string; slug: string };
    role: { name: string };
  }>;
}) {
  const membership = user.organisationMemberships[0] ?? null;
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    name: user.name,
    active: user.active,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    roles: user.roles.map((role) => role.name),
    organisation: membership
      ? {
          id: membership.organisationId,
          name: membership.organisation.name,
          slug: membership.organisation.slug,
          role: membership.role.name,
        }
      : null,
  };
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
