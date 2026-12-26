"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { DOUBT_FILE_MAX_COUNT } from "@/lib/doubt-files";
import { verifyUploads } from "@/lib/student-uploads";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, t } from "@/db";
import { canAskDoubt, canReplyToDoubt } from "@/lib/permissions";
import { placeStudent } from "@/lib/data/batches";
import { doubtAiEnabled } from "@/lib/doubts-ai";
import { enqueue } from "@/lib/jobs/queue";

type Result = { ok: true } | { ok: false; error: string };

/**
 * Posts a doubt for one of the student's courses, optionally about a lesson,
 * with files the browser has already uploaded to the student's own folder
 * in the private Cloudflare R2 bucket. Each file is checked there before it
 * is attached. The doubt goes to the student's assigned teacher for the
 * course (or waits for one, if the course has no teacher yet).
 */
export async function postDoubt(input: {
  courseId: string;
  lessonId: string | null;
  question: string;
  uploadId: string;
  files: { name: string; key: string }[];
}): Promise<Result> {
  try {
    const user = await requireRole("student");
    const db = getDb();
    const actor = { id: user.id, role: user.role };
    const question = input.question.trim();
    if (question.length < 3) return { ok: false, error: "Write your question." };
    if (question.length > 2000) return { ok: false, error: "Keep the question under 2,000 characters." };
    if (input.files.length > DOUBT_FILE_MAX_COUNT) return { ok: false, error: `Attach up to ${DOUBT_FILE_MAX_COUNT} files.` };

    if (!(await canAskDoubt(db, actor, input.courseId))) return { ok: false, error: "Choose one of your courses." };

    if (input.lessonId) {
      const lesson = await db
        .select({ id: t.lessons.id })
        .from(t.lessons)
        .where(and(eq(t.lessons.id, input.lessonId), eq(t.lessons.courseId, input.courseId)))
        .get();
      if (!lesson) return { ok: false, error: "That lesson isn't part of this course." };
    }

    // Confirm each file is in this student's upload folder, with an allowed type and size.
    const checked = await verifyUploads(user.id, "doubts", input.uploadId, input.files);
    if (!checked.ok) return checked;
    const attachments = checked.rows;

    const teacherId = await placeStudent(db, user.id, input.courseId);
    // With AI on, the AI answers first from the course's Library resources; the teacher then checks it.
    const ai = doubtAiEnabled();

    // The doubt and its files are written together, so a doubt never loses its attachments.
    const doubtId = crypto.randomUUID();
    try {
      await db.batch([
        db.insert(t.doubts).values({
          id: doubtId,
          courseId: input.courseId,
          lessonId: input.lessonId,
          studentId: user.id,
          question,
          teacherId,
          waitingSince: new Date(),
          aiState: ai ? "pending" : null,
        }),
        ...attachments.map((a) =>
          db.insert(t.doubtAttachments).values({
            doubtId,
            storagePath: a.storage_path,
            fileName: a.file_name,
            contentType: a.content_type,
            sizeBytes: a.size_bytes,
            uploadedBy: user.id,
          }),
        ),
      ]);
    } catch (error) {
      console.error(error);
      return { ok: false, error: "Couldn't post your doubt. Please try again." };
    }
    if (ai) {
      try {
        await enqueue({ type: "doubt.ai", doubtId });
      } catch (error) {
        // The doubt is saved either way; it just waits for the teacher.
        console.error("Couldn't queue the AI answer", error);
        await db.update(t.doubts).set({ aiState: "unavailable" }).where(eq(t.doubts.id, doubtId));
      }
    }

    revalidatePath("/learn/doubts");
    return { ok: true };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

/**
 * A follow-up from the student in the same thread (text, optional files).
 * Closed doubts take no more messages; a follow-up puts the doubt back to Waiting.
 */
export async function followUpDoubt(input: {
  doubtId: string;
  body: string;
  uploadId: string;
  files: { name: string; key: string }[];
}): Promise<Result> {
  try {
    const user = await requireRole("student");
    const db = getDb();
    const actor = { id: user.id, role: user.role };
    const body = input.body.trim();
    if (body.length < 1) return { ok: false, error: "Write your follow-up." };
    if (body.length > 2000) return { ok: false, error: "Keep it under 2,000 characters." };
    if (input.files.length > DOUBT_FILE_MAX_COUNT) return { ok: false, error: `Attach up to ${DOUBT_FILE_MAX_COUNT} files.` };

    const d = await db
      .select({ studentId: t.doubts.studentId, courseId: t.doubts.courseId, teacherId: t.doubts.teacherId, status: t.doubts.status })
      .from(t.doubts)
      .where(eq(t.doubts.id, input.doubtId))
      .get();
    if (!d || d.studentId !== user.id || !(await canReplyToDoubt(db, actor, d))) return { ok: false, error: "You can't reply to this doubt." };
    if (d.status === "closed") return { ok: false, error: "This doubt is closed. Ask a new one instead." };

    const checked = await verifyUploads(user.id, "doubts", input.uploadId, input.files);
    if (!checked.ok) return checked;

    const teacherId = d.teacherId ?? (await placeStudent(db, user.id, d.courseId));
    const replyId = crypto.randomUUID();
    await db.batch([
      db.insert(t.doubtReplies).values({ id: replyId, doubtId: input.doubtId, authorId: user.id, body }),
      ...checked.rows.map((a) =>
        db.insert(t.doubtAttachments).values({
          doubtId: input.doubtId,
          replyId,
          storagePath: a.storage_path,
          fileName: a.file_name,
          contentType: a.content_type,
          sizeBytes: a.size_bytes,
          uploadedBy: user.id,
        }),
      ),
      db.update(t.doubts).set({ status: "open", waitingSince: new Date(), teacherId }).where(eq(t.doubts.id, input.doubtId)),
    ]);
    revalidatePath("/learn/doubts");
    return { ok: true };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export type LessonDoubt = {
  id: string;
  question: string;
  status: string;
  created_at: string;
  /** The AI's answer, once it has one (answered or approved by the teacher). */
  ai_state: string | null;
  ai_answer: string | null;
  doubt_replies: { id: string; body: string; created_at: string; author: string }[];
};

/** The signed-in student's own doubts about one lesson, with replies. */
export async function myLessonDoubts(lessonId: string): Promise<LessonDoubt[]> {
  const user = await requireRole("student");
  const db = getDb();
  const doubts = await db
    .select({ id: t.doubts.id, question: t.doubts.question, status: t.doubts.status, created_at: t.doubts.createdAt, ai_state: t.doubts.aiState, ai_answer: t.doubts.aiAnswer })
    .from(t.doubts)
    .where(and(eq(t.doubts.lessonId, lessonId), eq(t.doubts.studentId, user.id)))
    .orderBy(desc(t.doubts.createdAt));
  if (doubts.length === 0) return [];
  const replies = await db
    .select({ id: t.doubtReplies.id, doubt_id: t.doubtReplies.doubtId, body: t.doubtReplies.body, created_at: t.doubtReplies.createdAt, author: t.profiles.fullName })
    .from(t.doubtReplies)
    .innerJoin(t.profiles, eq(t.profiles.id, t.doubtReplies.authorId))
    .where(inArray(t.doubtReplies.doubtId, doubts.map((d) => d.id)))
    .orderBy(asc(t.doubtReplies.createdAt));
  return doubts.map((d) => ({
    ...d,
    ai_answer: d.ai_state === "answered" || d.ai_state === "approved" ? d.ai_answer : null,
    created_at: d.created_at.toISOString(),
    doubt_replies: replies.filter((r) => r.doubt_id === d.id).map((r) => ({ id: r.id, body: r.body, created_at: r.created_at.toISOString(), author: r.author })),
  }));
}
