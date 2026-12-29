"use server";

import { and, eq, max } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, t } from "@/db";
import { getActor } from "@/lib/auth";
import { canAttachToDoubt, canEditCourse, canGradeSubmission, canReplyToDoubt, canRetryDoubtAi, canReviewDoubtAi, canUpdateDoubtStatus, type Actor } from "@/lib/permissions";
import { verifyUploads } from "@/lib/student-uploads";
import { DOUBT_FILE_MAX_COUNT } from "@/lib/doubt-files";
import { isStreamVideoId } from "@/lib/stream";
import { bumpPublicCache } from "@/lib/public-cache";
import { LESSON_KINDS } from "@/db/schema";
import { doubtAiEnabled } from "@/lib/doubts-ai";
import { enqueue } from "@/lib/jobs/queue";
import { effectiveAiState } from "@/lib/data/doubts";

/*
 * Teacher writes that the browser used to make straight to Supabase (where RLS
 * checked them). Each one now checks lib/permissions on the server first.
 */

type Result = { ok: true } | { ok: false; error: string };
const denied: Result = { ok: false, error: "You don't have access to this." };

async function staff(): Promise<Actor> {
  const a = await getActor();
  return a && (a.role === "teacher" || a.role === "admin") ? a : null;
}

async function routedDoubt(doubtId: string) {
  return getDb()
    .select({ studentId: t.doubts.studentId, courseId: t.doubts.courseId, teacherId: t.doubts.teacherId, status: t.doubts.status, aiState: t.doubts.aiState, aiAt: t.doubts.aiAt, createdAt: t.doubts.createdAt })
    .from(t.doubts)
    .where(eq(t.doubts.id, doubtId))
    .get();
}

/**
 * The routed teacher (or an admin) replies with text and optional files the
 * browser uploaded to their replies folder. The doubt becomes Answered, or
 * Closed when `close` is set.
 */
export async function replyToDoubt(input: {
  doubtId: string;
  body: string;
  uploadId: string;
  files: { name: string; key: string }[];
  close?: boolean;
}): Promise<Result> {
  const actor = await staff();
  const text = input.body.trim();
  if (!text) return { ok: false, error: "Write a reply." };
  if (text.length > 4000) return { ok: false, error: "Keep the reply under 4,000 characters." };
  if (input.files.length > DOUBT_FILE_MAX_COUNT) return { ok: false, error: `Attach up to ${DOUBT_FILE_MAX_COUNT} files.` };
  const db = getDb();
  const d = await routedDoubt(input.doubtId);
  if (!d || !(await canReplyToDoubt(db, actor, d)) || !(await canUpdateDoubtStatus(db, actor, d))) return denied;
  if (input.files.length > 0 && !(await canAttachToDoubt(db, actor, d))) return denied;

  const checked = await verifyUploads(actor!.id, "replies", input.uploadId, input.files);
  if (!checked.ok) return checked;

  const replyId = crypto.randomUUID();
  await db.batch([
    db.insert(t.doubtReplies).values({ id: replyId, doubtId: input.doubtId, authorId: actor!.id, body: text }),
    ...checked.rows.map((a) =>
      db.insert(t.doubtAttachments).values({
        doubtId: input.doubtId,
        replyId,
        storagePath: a.storage_path,
        fileName: a.file_name,
        contentType: a.content_type,
        sizeBytes: a.size_bytes,
        uploadedBy: actor!.id,
      }),
    ),
    db
      .update(t.doubts)
      .set({ status: input.close ? "closed" : "answered", waitingSince: null })
      .where(eq(t.doubts.id, input.doubtId)),
  ]);
  revalidatePath("/teach/doubts");
  revalidatePath("/teach");
  return { ok: true };
}

/** The routed teacher (or an admin) marks a doubt Answered or Closed without writing a reply. */
export async function setDoubtStatus(doubtId: string, status: "answered" | "closed"): Promise<Result> {
  if (status !== "answered" && status !== "closed") return { ok: false, error: "Choose Answered or Closed." };
  const actor = await staff();
  const db = getDb();
  const d = await routedDoubt(doubtId);
  if (!d || !(await canUpdateDoubtStatus(db, actor, d))) return denied;
  await db.update(t.doubts).set({ status, waitingSince: null }).where(eq(t.doubts.id, doubtId));
  revalidatePath("/teach/doubts");
  revalidatePath("/teach");
  return { ok: true };
}

/**
 * The routed teacher (or an admin) approves the AI's answer to a doubt, as it
 * is or corrected (`answer`). The student then sees it as checked by the
 * teacher, and the doubt counts as Answered.
 */
export async function reviewDoubtAi(doubtId: string, answer?: string): Promise<Result> {
  const actor = await staff();
  const db = getDb();
  const d = await routedDoubt(doubtId);
  if (!d || !(await canReviewDoubtAi(db, actor, d))) return denied;
  if (d.aiState !== "answered" && d.aiState !== "approved") return { ok: false, error: "There's no AI answer to approve on this doubt." };
  const text = answer?.trim();
  if (answer !== undefined && !text) return { ok: false, error: "Write the corrected answer, or approve it as it is." };
  if (text && text.length > 8000) return { ok: false, error: "Keep the answer under 8,000 characters." };
  await db
    .update(t.doubts)
    .set({
      aiState: "approved",
      aiReviewedBy: actor!.id,
      aiReviewedAt: new Date(),
      ...(text ? { aiAnswer: text, aiEdited: true } : {}),
      ...(d.status === "open" ? { status: "answered" as const, waitingSince: null } : {}),
    })
    .where(eq(t.doubts.id, doubtId));
  revalidatePath("/teach/doubts");
  revalidatePath("/teach");
  revalidatePath("/learn/doubts");
  return { ok: true };
}

/**
 * "Ask AI again": the routed teacher (or an admin) asks the AI to answer a doubt it
 * couldn't answer before, e.g. after uploading material on it. One fresh request,
 * within the school's AI budget; the cost appears in Admin → AI usage.
 */
export async function retryDoubtAi(doubtId: string): Promise<Result> {
  const actor = await staff();
  const db = getDb();
  const d = await routedDoubt(doubtId);
  if (!d || !(await canRetryDoubtAi(db, actor, d))) return denied;
  const state = d.aiState ? effectiveAiState(d.aiState, d.aiAt ?? d.createdAt) : null;
  if (state === "pending" || state === "working") return { ok: false, error: "The AI is already working on this doubt." };
  if (state === "answered" || state === "approved") return { ok: false, error: "This doubt already has an AI answer." };
  if (!doubtAiEnabled()) return { ok: false, error: "AI answers are switched off on this site." };
  await db.update(t.doubts).set({ aiState: "pending", aiAnswer: null, aiSources: null, aiAt: new Date() }).where(eq(t.doubts.id, doubtId));
  try {
    await enqueue({ type: "doubt.ai", doubtId, fresh: true });
  } catch (error) {
    console.error("Couldn't queue the AI answer", error);
    await db.update(t.doubts).set({ aiState: "unavailable" }).where(eq(t.doubts.id, doubtId));
    return { ok: false, error: "Couldn't ask the AI right now. Please try again." };
  }
  revalidatePath("/teach/doubts");
  revalidatePath("/learn/doubts");
  return { ok: true };
}

export async function addChapter(courseId: string, title: string): Promise<Result> {
  const actor = await staff();
  const db = getDb();
  if (!(await canEditCourse(db, actor, courseId))) return denied;
  const name = title.trim();
  if (!name || name.length > 200) return { ok: false, error: "Enter a chapter title (up to 200 characters)." };
  const [last] = await db.select({ p: max(t.chapters.position) }).from(t.chapters).where(eq(t.chapters.courseId, courseId));
  await db.insert(t.chapters).values({ courseId, title: name, position: (last?.p ?? -1) + 1 });
  revalidatePath(`/teach/courses/${courseId}`, "layout");
  return { ok: true };
}

export async function addLesson(courseId: string, chapterId: string, title: string, kind: string): Promise<Result> {
  const actor = await staff();
  const db = getDb();
  if (!(await canEditCourse(db, actor, courseId))) return denied;
  const ch = await db.select({ id: t.chapters.id }).from(t.chapters).where(and(eq(t.chapters.id, chapterId), eq(t.chapters.courseId, courseId))).get();
  if (!ch) return { ok: false, error: "That chapter isn't part of this course." };
  const name = title.trim();
  if (!name || name.length > 200) return { ok: false, error: "Enter a lesson title (up to 200 characters)." };
  if (!(LESSON_KINDS as readonly string[]).includes(kind)) return { ok: false, error: "Choose a lesson type." };
  const [last] = await db.select({ p: max(t.lessons.position) }).from(t.lessons).where(eq(t.lessons.chapterId, chapterId));
  await db.insert(t.lessons).values({ chapterId, courseId, title: name, kind: kind as (typeof LESSON_KINDS)[number], position: (last?.p ?? -1) + 1 });
  await bumpPublicCache(db);
  revalidatePath(`/teach/courses/${courseId}`, "layout");
  return { ok: true };
}

export async function updateLesson(
  lessonId: string,
  input: { title: string; body: string | null; videoPlaybackId: string | null; durationSec: number | null; isFreePreview: boolean },
): Promise<Result> {
  const actor = await staff();
  const db = getDb();
  const lesson = await db.select({ courseId: t.lessons.courseId }).from(t.lessons).where(eq(t.lessons.id, lessonId)).get();
  if (!lesson || !(await canEditCourse(db, actor, lesson.courseId))) return denied;
  const title = input.title.trim();
  if (!title || title.length > 200) return { ok: false, error: "Enter a lesson title (up to 200 characters)." };
  const videoId = input.videoPlaybackId?.trim() || null;
  if (videoId && !isStreamVideoId(videoId)) {
    return { ok: false, error: "That isn't a Cloudflare Stream video ID: copy the 32-character ID from the video's page in Stream." };
  }
  const duration = input.durationSec != null && Number.isFinite(input.durationSec) && input.durationSec >= 0 ? Math.round(input.durationSec) : null;
  await db
    .update(t.lessons)
    .set({ title, body: input.body || null, videoPlaybackId: videoId, durationSec: duration, isFreePreview: input.isFreePreview })
    .where(eq(t.lessons.id, lessonId));
  await bumpPublicCache(db);
  revalidatePath(`/teach/courses/${lesson.courseId}`, "layout");
  return { ok: true };
}

/** Publish or unpublish ("teacher or admin edits"). */
export async function setCoursePublished(courseId: string, published: boolean): Promise<Result> {
  const actor = await staff();
  const db = getDb();
  if (!(await canEditCourse(db, actor, courseId))) return denied;
  await db.update(t.courses).set({ status: published ? "published" : "draft" }).where(eq(t.courses.id, courseId));
  await bumpPublicCache(db);
  revalidatePath(`/teach/courses/${courseId}`, "layout");
  revalidatePath("/admin/courses");
  revalidatePath("/learn");
  return { ok: true };
}

/** Grade an assignment submission (staff of the course only; the student never sets marks). */
export async function gradeSubmission(submissionId: string, marks: number, feedback: string): Promise<Result> {
  const actor = await staff();
  const db = getDb();
  const s = await db
    .select({ courseId: t.lessons.courseId, studentId: t.submissions.studentId, maxMarks: t.assignments.maxMarks })
    .from(t.submissions)
    .innerJoin(t.assignments, eq(t.assignments.id, t.submissions.assignmentId))
    .innerJoin(t.lessons, eq(t.lessons.id, t.assignments.lessonId))
    .where(eq(t.submissions.id, submissionId))
    .get();
  if (!s || !(await canGradeSubmission(db, actor, s))) return denied;
  if (!Number.isFinite(marks) || marks < 0 || marks > s.maxMarks) return { ok: false, error: `Marks must be 0–${s.maxMarks}.` };
  await db
    .update(t.submissions)
    .set({ marks, feedback: feedback.trim() || null, gradedBy: actor!.id, gradedAt: new Date() })
    .where(eq(t.submissions.id, submissionId));
  revalidatePath("/teach/grading");
  return { ok: true };
}
