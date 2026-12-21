"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { DOUBT_FILE_MAX_COUNT } from "@/lib/doubt-files";
import { verifyUploads } from "@/lib/student-uploads";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, t } from "@/db";
import { canAskDoubt } from "@/lib/permissions";

type Result = { ok: true } | { ok: false; error: string };

/**
 * Posts a doubt for one of the student's courses, optionally about a lesson,
 * with files the browser has already uploaded to the student's own folder
 * in the private Cloudflare R2 bucket. Each file is checked there before it
 * is attached.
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

    // The doubt and its files are written together, so a doubt never loses its attachments.
    const doubtId = crypto.randomUUID();
    try {
      await db.batch([
        db.insert(t.doubts).values({ id: doubtId, courseId: input.courseId, lessonId: input.lessonId, studentId: user.id, question }),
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
  doubt_replies: { id: string; body: string; created_at: string; author: string }[];
};

/** The signed-in student's own doubts about one lesson, with replies. */
export async function myLessonDoubts(lessonId: string): Promise<LessonDoubt[]> {
  const user = await requireRole("student");
  const db = getDb();
  const doubts = await db
    .select({ id: t.doubts.id, question: t.doubts.question, status: t.doubts.status, created_at: t.doubts.createdAt })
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
    created_at: d.created_at.toISOString(),
    doubt_replies: replies.filter((r) => r.doubt_id === d.id).map((r) => ({ id: r.id, body: r.body, created_at: r.created_at.toISOString(), author: r.author })),
  }));
}
