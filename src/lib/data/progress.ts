import "server-only";
import { eq, sql } from "drizzle-orm";
import { t, type Db } from "@/db";
import { canReadLesson, canWriteOwnProgress, type Actor } from "@/lib/permissions";

/** A lesson the actor may watch, with what the player needs; null if not allowed. */
export async function watchableLesson(db: Db, actor: Actor, lessonId: string) {
  const lesson = await db
    .select({
      courseId: t.lessons.courseId,
      isFreePreview: t.lessons.isFreePreview,
      videoId: t.lessons.videoPlaybackId,
      durationSec: t.lessons.durationSec,
    })
    .from(t.lessons)
    .where(eq(t.lessons.id, lessonId))
    .get();
  if (!lesson || !(await canReadLesson(db, actor, lesson))) return null;
  return lesson;
}

/**
 * Saves where a student is in a lesson video. Called every ~20 s while playing,
 * on pause and when the page closes, never per frame (docs/SCALING.md).
 * Reaching the end marks the lesson complete; nothing un-completes it here.
 */
export async function saveVideoProgress(
  db: Db,
  actor: Actor,
  input: { lessonId: string; positionSec: number; ended: boolean },
): Promise<"ok" | "forbidden" | "invalid"> {
  if (!actor || !canWriteOwnProgress(actor, actor.id)) return "forbidden";
  const position = Math.floor(Number(input.positionSec));
  if (!Number.isFinite(position) || position < 0 || position > 24 * 3600) return "invalid";
  const lesson = await watchableLesson(db, actor, input.lessonId);
  if (!lesson) return "forbidden";
  const capped = lesson.durationSec ? Math.min(position, lesson.durationSec) : position;

  const P = t.lessonProgress;
  await db
    .insert(P)
    .values({ studentId: actor.id, lessonId: input.lessonId, lastPositionSec: capped, completed: input.ended })
    .onConflictDoUpdate({
      target: [P.studentId, P.lessonId],
      set: {
        lastPositionSec: capped,
        completed: input.ended ? true : sql`${P.completed}`,
      },
    });
  return "ok";
}
