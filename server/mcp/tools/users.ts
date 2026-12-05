import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { prisma } from "~/lib/db.server";
import { assertMcpAdmin, McpAuthError } from "../auth";
import type { RegisterToolsOptions } from "../types";

const listUsersSchema = z.object({
  limit: z.number().int().min(1).max(100).optional().default(20),
  cursor: z.string().cuid().optional(),
  query: z.string().min(1).max(100).optional(),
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
  roles: { select: { name: true } },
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

export function registerAdminUserTools(
  server: McpServer,
  options: RegisterToolsOptions
): void {
  if (!options.isAdmin) return;

  const { auth } = options;

  server.registerTool(
    "list_users",
    {
      title: "List users",
      description:
        "Admin only. List users with safe profile fields (no passwords or secrets).",
      inputSchema: listUsersSchema.shape,
    },
    async (args, _extra) => {
      try {
        assertMcpAdmin(auth);
        const { limit, cursor, query } = listUsersSchema.parse(args);
        const users = await prisma.user.findMany({
          where: query
            ? {
                OR: [
                  { email: { contains: query, mode: "insensitive" } },
                  { username: { contains: query, mode: "insensitive" } },
                  { name: { contains: query, mode: "insensitive" } },
                ],
              }
            : undefined,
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
      description:
        "Admin only. Fetch one user by id with safe profile fields only.",
      inputSchema: getUserSchema.shape,
    },
    async (args, _extra) => {
      try {
        assertMcpAdmin(auth);
        const { userId } = getUserSchema.parse(args);
        const user = await prisma.user.findUnique({
          where: { id: userId },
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
}) {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    name: user.name,
    active: user.active,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    roles: user.roles.map((role) => role.name),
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
