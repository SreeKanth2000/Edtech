"use server";

import { and, eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { getActor } from "@/lib/auth";
import { watchableLesson } from "@/lib/data/progress";
import { isStreamConfigured, playerUrl } from "@/lib/stream";

/**
 * The signed player URL for a lesson's video, requested only when the viewer
 * presses play. Checks access (enrolled, staff, or a free preview) first.
 */
export async function getLessonPlayer(lessonId: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "Please log in again." };
  const db = getDb();
  const lesson = await watchableLesson(db, actor, lessonId);
  if (!lesson?.videoId) return { ok: false, error: "This video isn't available." };
  if (!isStreamConfigured()) return { ok: false, error: "Video playback isn't set up yet." };

  const progress = await db
    .select({ at: t.lessonProgress.lastPositionSec, done: t.lessonProgress.completed })
    .from(t.lessonProgress)
    .where(and(eq(t.lessonProgress.studentId, actor.id), eq(t.lessonProgress.lessonId, lessonId)))
    .get();
  // Resume where they left off, unless they finished it.
  const start = progress && !progress.done ? progress.at : 0;
  try {
    return { ok: true, url: await playerUrl(lesson.videoId, start) };
  } catch (err) {
    console.error(err);
    return { ok: false, error: "Couldn't start the video. Please try again." };
  }
}
