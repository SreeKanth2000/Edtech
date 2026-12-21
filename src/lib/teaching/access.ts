import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { unstable_rethrow } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { getDb, t, type Db } from "@/db";
import { teaches } from "@/lib/permissions";
import { AI_NOT_SET_UP_MESSAGE, AiError, AiNotConfiguredError } from "@/lib/ai";
import { toLessonText } from "./lesson-text";

/** An error whose message is safe to show the user. */
export class UserError extends Error {}

/** The signed-in teacher, if assigned to this course; throws otherwise. */
export async function teacherForCourse(courseId: string) {
  const user = await requireRole("teacher");
  const db = getDb();
  const actor = { id: user.id, role: user.role };
  if (!(await teaches(db, actor, courseId))) throw new UserError("You don't teach this course.");
  return { user, db, actor };
}

/** Lessons of this course as plain text, in the order given. */
export async function loadLessons(db: Db, courseId: string, lessonIds: string[]) {
  if (lessonIds.length === 0) return [];
  const rows = await db
    .select({ id: t.lessons.id, title: t.lessons.title, body: t.lessons.body })
    .from(t.lessons)
    .where(and(eq(t.lessons.courseId, courseId), inArray(t.lessons.id, lessonIds)));
  const byId = new Map(rows.map((l) => [l.id, l]));
  return lessonIds.flatMap((id) => {
    const l = byId.get(id);
    return l ? [toLessonText(l)] : [];
  });
}

/**
 * Turns a thrown error into a message for the form. "AI not configured"
 * becomes a friendly note; unexpected errors are logged and stay generic, so
 * no stack trace reaches the browser.
 */
export function errorMessage(err: unknown) {
  unstable_rethrow(err);
  if (err instanceof AiNotConfiguredError) return AI_NOT_SET_UP_MESSAGE;
  if (err instanceof AiError || err instanceof UserError) return err.message;
  console.error(err);
  return "Something went wrong. Please try again.";
}
