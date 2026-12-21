"use server";

import { eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { getActor } from "@/lib/auth";
import { canReadLesson, canWriteOwnProgress } from "@/lib/permissions";

/** Marks a lesson complete or not, for the signed-in student only. */
export async function setLessonComplete(lessonId: string, completed: boolean) {
  const actor = await getActor();
  if (!actor || !canWriteOwnProgress(actor, actor.id)) return { error: "Please log in again." };
  const db = getDb();
  const lesson = await db
    .select({ courseId: t.lessons.courseId, isFreePreview: t.lessons.isFreePreview })
    .from(t.lessons)
    .where(eq(t.lessons.id, lessonId))
    .get();
  if (!lesson || !(await canReadLesson(db, actor, lesson))) return { error: "You don't have access to this lesson." };

  const P = t.lessonProgress;
  // Unmarking keeps the row, so the video's resume position survives.
  await db
    .insert(P)
    .values({ studentId: actor.id, lessonId, completed })
    .onConflictDoUpdate({ target: [P.studentId, P.lessonId], set: { completed } });
  return { ok: true as const };
}
