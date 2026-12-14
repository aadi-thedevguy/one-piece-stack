import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { Prisma } from "prisma/generated/client";
import { z } from "zod";
import { trackEvent } from "~/lib/analytics.server";
import { cache } from "~/lib/cache.server";
import { prisma } from "~/lib/db.server";
import {
  assertMcpPermission,
  McpAuthError,
  mcpAuthHasPermission,
} from "../auth";
import type { McpAuthContext, RegisterToolsOptions } from "../types";

const noteIdSchema = z.object({
  noteId: z.string().cuid(),
});

const createNoteSchema = z.object({
  title: z.string().min(1).max(100),
  content: z.string().min(1).max(10_000),
});

const updateNoteSchema = z.object({
  noteId: z.string().cuid(),
  title: z.string().min(1).max(100).optional(),
  content: z.string().min(1).max(10_000).optional(),
});

const listNotesSchema = z.object({
  limit: z.number().int().min(1).max(100).optional().default(20),
  cursor: z.string().cuid().optional(),
  organisationId: z.string().cuid().optional(),
});

const noteSelect = {
  id: true,
  title: true,
  content: true,
  createdAt: true,
  updatedAt: true,
  ownerId: true,
  owner: {
    select: {
      id: true,
      name: true,
      username: true,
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

async function findAccessibleNote(
  auth: McpAuthContext,
  noteId: string,
  action: "read" | "update" | "delete"
) {
  const note = await prisma.note.findUnique({
    where: { id: noteId },
    select: {
      ...noteSelect,
      owner: {
        select: {
          id: true,
          name: true,
          username: true,
          organisationMemberships: {
            take: 1,
            select: { organisationId: true },
          },
        },
      },
    },
  });

  if (!note) {
    return null;
  }

  if (auth.isSuperadmin) {
    return note;
  }

  const isOwn = note.ownerId === auth.userId;
  if (isOwn) {
    assertMcpPermission(auth, `${action}:note:own`);
    return note;
  }

  const noteOrgId = note.owner.organisationMemberships[0]?.organisationId;
  if (!auth.organisationId || noteOrgId !== auth.organisationId) {
    // Do not reveal notes outside the caller's organisation
    return null;
  }

  assertMcpPermission(auth, `${action}:note:any`);
  return note;
}

function buildListNotesWhere(
  auth: McpAuthContext,
  requestedOrgId?: string
): Prisma.NoteWhereInput {
  if (auth.isSuperadmin) {
    return requestedOrgId
      ? {
          owner: {
            organisationMemberships: {
              some: { organisationId: requestedOrgId },
            },
          },
        }
      : {};
  }

  if (mcpAuthHasPermission(auth, "read:note:any") && auth.organisationId) {
    return {
      owner: {
        organisationMemberships: {
          some: { organisationId: auth.organisationId },
        },
      },
    };
  }

  assertMcpPermission(auth, "read:note:own");
  return { ownerId: auth.userId };
}

export function registerNoteTools(
  server: McpServer,
  options: RegisterToolsOptions
): void {
  const { auth } = options;

  server.registerTool(
    "list_notes",
    {
      title: "List notes",
      description:
        "List notes visible to the caller (own notes, or all organisation notes when permitted with read:note:any; superadmin can optionally filter by organisationId).",
      inputSchema: listNotesSchema.shape,
    },
    async (args, _extra) => {
      try {
        const { limit, cursor, organisationId } = listNotesSchema.parse(args);
        const where = buildListNotesWhere(auth, organisationId);
        const notes = await prisma.note.findMany({
          where,
          select: noteSelect,
          orderBy: { updatedAt: "desc" },
          take: limit,
          ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        });
        return textResult({ notes, nextCursor: notes.at(-1)?.id ?? null });
      } catch (error) {
        return mapToolError(error);
      }
    }
  );

  server.registerTool(
    "get_note",
    {
      title: "Get note",
      description:
        "Get a single note by id if owned by you or within your organisation when read:note:any is granted.",
      inputSchema: noteIdSchema.shape,
    },
    async (args, _extra) => {
      try {
        const { noteId } = noteIdSchema.parse(args);
        const note = await findAccessibleNote(auth, noteId, "read");
        if (!note) return errorResult("Note not found");
        return textResult({
          note: {
            id: note.id,
            title: note.title,
            content: note.content,
            createdAt: note.createdAt,
            updatedAt: note.updatedAt,
            ownerId: note.ownerId,
            owner: {
              id: note.owner.id,
              name: note.owner.name,
              username: note.owner.username,
            },
          },
        });
      } catch (error) {
        return mapToolError(error);
      }
    }
  );

  server.registerTool(
    "create_note",
    {
      title: "Create note",
      description: "Create a note owned by the authenticated user.",
      inputSchema: createNoteSchema.shape,
    },
    async (args, _extra) => {
      try {
        assertMcpPermission(auth, "create:note:own");
        const data = createNoteSchema.parse(args);
        const note = await prisma.note.create({
          data: {
            title: data.title,
            content: data.content,
            ownerId: auth.userId,
          },
          select: noteSelect,
        });
        await cache.delete(`user-notes:${auth.userId}`);
        await trackEvent({
          type: "note.created",
          userId: auth.userId,
          organisationId: auth.organisationId,
          metadata: { noteId: note.id, via: "mcp" },
        });
        return textResult({ note });
      } catch (error) {
        return mapToolError(error);
      }
    }
  );

  server.registerTool(
    "update_note",
    {
      title: "Update note",
      description:
        "Update title and/or content of your note, or an organisation member's note when update:note:any is granted. At least one field required.",
      inputSchema: updateNoteSchema.shape,
    },
    async (args, _extra) => {
      try {
        const data = updateNoteSchema.parse(args);
        if (!(data.title || data.content)) {
          return errorResult("Provide title and/or content to update");
        }

        const existing = await findAccessibleNote(auth, data.noteId, "update");
        if (!existing) return errorResult("Note not found");

        const note = await prisma.note.update({
          where: { id: existing.id },
          data: {
            ...(data.title ? { title: data.title } : {}),
            ...(data.content ? { content: data.content } : {}),
          },
          select: noteSelect,
        });
        await cache.delete(`note:${note.id}`);
        await cache.delete(`user-notes:${auth.userId}`);
        if (existing.ownerId !== auth.userId) {
          await cache.delete(`user-notes:${existing.ownerId}`);
        }
        await trackEvent({
          type: "note.updated",
          userId: auth.userId,
          organisationId: auth.organisationId,
          metadata: { noteId: note.id, via: "mcp" },
        });
        return textResult({ note });
      } catch (error) {
        return mapToolError(error);
      }
    }
  );

  server.registerTool(
    "delete_note",
    {
      title: "Delete note",
      description:
        "Delete your note, or an organisation member's note when delete:note:any is granted.",
      inputSchema: noteIdSchema.shape,
    },
    async (args, _extra) => {
      try {
        const { noteId } = noteIdSchema.parse(args);
        const existing = await findAccessibleNote(auth, noteId, "delete");
        if (!existing) return errorResult("Note not found");

        await prisma.note.delete({ where: { id: existing.id } });
        await cache.delete(`note:${existing.id}`);
        await cache.delete(`user-notes:${auth.userId}`);
        if (existing.ownerId !== auth.userId) {
          await cache.delete(`user-notes:${existing.ownerId}`);
        }
        await trackEvent({
          type: "note.deleted",
          userId: auth.userId,
          organisationId: auth.organisationId,
          metadata: { noteId: existing.id, via: "mcp" },
        });
        return textResult({ deleted: true, noteId: existing.id });
      } catch (error) {
        return mapToolError(error);
      }
    }
  );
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
