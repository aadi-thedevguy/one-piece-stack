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
import type { Route } from "./+types/new";
import {
  NoteEditor,
  ErrorBoundary as NoteEditorErrorBoundary,
  NoteEditorSchema,
} from "./note-editor";

export async function loader({ context }: Route.LoaderArgs) {
  const userId = context.get(userIdContext) as string;
  invariantResponse(Boolean(userId), "Unauthorized", { status: 401 });
  await requireNotePermission(userId, "create");
  return {};
}

export async function action({ request, context }: Route.ActionArgs) {
  const userId = context.get(userIdContext) as string;
  invariantResponse(Boolean(userId), "Unauthorized", { status: 401 });
  await requireNotePermission(userId, "create");

  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  const submission = await parseWithZod(formData, {
    schema: NoteEditorSchema.superRefine(async (data, ctx) => {
      if (!data.id) return;

      const note = await prisma.note.findUnique({
        select: { id: true },
        where: { id: data.id, ownerId: userId },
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

  const updatedNote = await prisma.note.upsert({
    select: { id: true },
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

  await cache.delete(`user-notes:${userId}`);
  await trackEvent({
    type: "note.created",
    userId,
    metadata: { noteId: updatedNote.id },
  });

  return redirectDocumentWithToast(`/notes/${updatedNote.id}`, {
    type: "success",
    title: "Success",
    description: "Your note has been created.",
  });
}

export default function NewNoteRoute({ actionData }: Route.ComponentProps) {
  return <NoteEditor actionData={actionData} />;
}

export function ErrorBoundary() {
  return <NoteEditorErrorBoundary />;
}
