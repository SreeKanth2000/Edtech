"use server";

import { and, eq } from "drizzle-orm";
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
  if (completed) {
    await db
      .insert(P)
      .values({ studentId: actor.id, lessonId, completed: true })
      .onConflictDoUpdate({ target: [P.studentId, P.lessonId], set: { completed: true } });
  } else {
    await db.delete(P).where(and(eq(P.studentId, actor.id), eq(P.lessonId, lessonId)));
  }
  return { ok: true as const };
}
