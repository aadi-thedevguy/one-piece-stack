import { parseWithZod } from "@conform-to/zod";
import { invariantResponse } from "@epic-web/invariant";
import { createId as cuid } from "@paralleldrive/cuid2";
import { data } from "react-router";
import { z } from "zod";
import { userIdContext } from "~/context";
import { trackEvent } from "~/lib/analytics.server";
import { requireNotePermission } from "~/lib/auth/organisation.server";
import { cache } from "~/lib/cache.server";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import { redirectDocumentWithToast } from "~/lib/toast.server";
import type { Route } from "./+types/$noteId_.edit";
import {
  NoteEditor,
  ErrorBoundary as NoteEditorErrorBoundary,
  NoteEditorSchema,
} from "./note-editor";

export async function loader({ params, context }: Route.LoaderArgs) {
  const userId = context.get(userIdContext) as string;
  invariantResponse(Boolean(userId), "Unauthorized", { status: 401 });

  const note = await prisma.note.findUnique({
    where: { id: params.noteId },
    select: {
      id: true,
      title: true,
      content: true,
      ownerId: true,
    },
  });

  invariantResponse(note, "Not found", { status: 404 });
  await requireNotePermission(userId, "update", note.ownerId);
  return { note };
}

export async function action({ request, context }: Route.ActionArgs) {
  const userId = context.get(userIdContext) as string;
  invariantResponse(Boolean(userId), "Unauthorized", { status: 401 });

  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  const submission = await parseWithZod(formData, {
    schema: NoteEditorSchema.superRefine(async (data, ctx) => {
      if (!data.id) return;

      const note = await prisma.note.findUnique({
        select: { id: true, ownerId: true },
        where: { id: data.id },
      });
      if (!note) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Note not found",
        });
      }
    }).transform(async (data) => {
      const noteId = data.id ?? cuid();
      return {
        ...data,
        id: noteId,
      };
    }),
    async: true,
  });

  if (submission.status !== "success") {
    return data(
      { result: submission.reply() },
      { status: submission.status === "error" ? 400 : 200 }
    );
  }

  const { id: noteId, title, content } = submission.value;

  const existing = await prisma.note.findUnique({
    where: { id: noteId },
    select: { ownerId: true },
  });
  await requireNotePermission(userId, "update", existing?.ownerId ?? userId);

  const updatedNote = await prisma.note.upsert({
    select: { id: true, owner: { select: { username: true } } },
    where: { id: noteId },
    create: {
      id: noteId,
      ownerId: userId,
      title,
      content,
    },
    update: {
      title,
      content,
    },
  });

  await cache.delete(`note:${noteId}`);
  await cache.delete(`user-notes:${userId}`);
  if (existing?.ownerId && existing.ownerId !== userId) {
    await cache.delete(`user-notes:${existing.ownerId}`);
  }
  await trackEvent({
    type: "note.updated",
    userId,
    metadata: { noteId: updatedNote.id },
  });

  return redirectDocumentWithToast(`/notes/${updatedNote.id}`, {
    type: "success",
    title: "Success",
    description: "Your note has been updated.",
  });
}

export default function NoteEditRoute({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  return (
    <NoteEditor actionData={actionData} edit={true} note={loaderData.note} />
  );
}
export function ErrorBoundary() {
  return <NoteEditorErrorBoundary />;
}
