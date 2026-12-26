"use server";

import { getCurrentUser } from "@/lib/auth";
import { eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { canManageCourse, canReadLesson } from "@/lib/permissions";
import { aiModel, summarizeNotes, type LessonSummary } from "@/lib/ai";
import { meteredAi } from "@/lib/ai-run";
import { errorMessage } from "./access";
import { hashText, toLessonText } from "./lesson-text";

type Result = { ok: true; summary: LessonSummary; generatedAt: string } | { ok: false; error: string };

/**
 * AI notes for a lesson, for anyone who can read the lesson. Cached per lesson
 * and rebuilt when the lesson text changes; only the course's teachers (or an
 * admin) can force a fresh one. Returns { ok: false } with a friendly message
 * while AI isn't set up.
 */
export async function getLessonSummary(lessonId: string, refresh = false): Promise<Result> {
  try {
    const user = await getCurrentUser();
    if (!user) return { ok: false, error: "Please sign in." };

    const db = getDb();
    const actor = { id: user.id, role: user.role };
    const lesson = await db
      .select({ id: t.lessons.id, title: t.lessons.title, body: t.lessons.body, course_id: t.lessons.courseId, is_free_preview: t.lessons.isFreePreview })
      .from(t.lessons)
      .where(eq(t.lessons.id, lessonId))
      .get();
    // Same answer whether it doesn't exist or they can't read it.
    if (!lesson || !(await canReadLesson(db, actor, { courseId: lesson.course_id, isFreePreview: lesson.is_free_preview }))) {
      return { ok: false, error: "Lesson not found." };
    }

    const text = toLessonText(lesson);
    const hash = hashText(text.text);
    const S = t.lessonSummaries;
    const cached = await db.select().from(S).where(eq(S.lessonId, lessonId)).get();

    // Only the course's teachers (or an admin) can force a fresh one.
    const canRefresh = refresh && (await canManageCourse(db, actor, lesson.course_id));

    if (cached && cached.sourceHash === hash && !canRefresh) {
      return { ok: true, summary: JSON.parse(cached.summary) as LessonSummary, generatedAt: cached.generatedAt.toISOString() };
    }

    // Students' requests count against the school's budget; a teacher's against theirs too.
    const run = await meteredAi(
      db,
      { teacherId: user.role === "teacher" ? user.id : null, courseId: lesson.course_id, tool: "lesson_summary", model: aiModel(), maxTokens: 1200 },
      (onUsage) => summarizeNotes({ userId: user.id, lesson: text, onUsage, fresh: canRefresh }),
    );
    if (!run.ok) return { ok: false, error: run.message };
    const summary = run.value;
    const now = new Date();
    const row = { summary: JSON.stringify(summary), sourceHash: hash, generatedAt: now };
    await db.insert(S).values({ lessonId, ...row }).onConflictDoUpdate({ target: S.lessonId, set: row });
    const generatedAt = now.toISOString();
    return { ok: true, summary, generatedAt };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
