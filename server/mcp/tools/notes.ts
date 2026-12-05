import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { prisma } from "~/lib/db.server";
import { assertMcpPermission, McpAuthError } from "../auth";
import type { RegisterToolsOptions } from "../types";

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
});

const noteSelect = {
  id: true,
  title: true,
  content: true,
  createdAt: true,
  updatedAt: true,
  ownerId: true,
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

export function registerNoteTools(
  server: McpServer,
  options: RegisterToolsOptions
): void {
  const { auth } = options;

  server.registerTool(
    "list_notes",
    {
      title: "List own notes",
      description: "List notes owned by the authenticated user.",
      inputSchema: listNotesSchema.shape,
    },
    async (args, _extra) => {
      try {
        assertMcpPermission(auth, "read:note:own");
        const { limit, cursor } = listNotesSchema.parse(args);
        const notes = await prisma.note.findMany({
          where: { ownerId: auth.userId },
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
      title: "Get own note",
      description: "Get a single note by id. Only notes you own are returned.",
      inputSchema: noteIdSchema.shape,
    },
    async (args, _extra) => {
      try {
        assertMcpPermission(auth, "read:note:own");
        const { noteId } = noteIdSchema.parse(args);
        const note = await prisma.note.findFirst({
          where: { id: noteId, ownerId: auth.userId },
          select: noteSelect,
        });
        if (!note) return errorResult("Note not found");
        return textResult({ note });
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
        return textResult({ note });
      } catch (error) {
        return mapToolError(error);
      }
    }
  );

  server.registerTool(
    "update_note",
    {
      title: "Update own note",
      description:
        "Update title and/or content of a note you own. At least one field required.",
      inputSchema: updateNoteSchema.shape,
    },
    async (args, _extra) => {
      try {
        assertMcpPermission(auth, "update:note:own");
        const data = updateNoteSchema.parse(args);
        if (!(data.title || data.content)) {
          return errorResult("Provide title and/or content to update");
        }

        const existing = await prisma.note.findFirst({
          where: { id: data.noteId, ownerId: auth.userId },
          select: { id: true },
        });
        if (!existing) return errorResult("Note not found");

        const note = await prisma.note.update({
          where: { id: existing.id },
          data: {
            ...(data.title ? { title: data.title } : {}),
            ...(data.content ? { content: data.content } : {}),
          },
          select: noteSelect,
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
      title: "Delete own note",
      description: "Delete a note you own.",
      inputSchema: noteIdSchema.shape,
    },
    async (args, _extra) => {
      try {
        assertMcpPermission(auth, "delete:note:own");
        const { noteId } = noteIdSchema.parse(args);
        const existing = await prisma.note.findFirst({
          where: { id: noteId, ownerId: auth.userId },
          select: { id: true },
        });
        if (!existing) return errorResult("Note not found");

        await prisma.note.delete({ where: { id: existing.id } });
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
