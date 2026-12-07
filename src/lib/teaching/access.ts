import "server-only";
import { unstable_rethrow } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AI_NOT_SET_UP_MESSAGE, AiError, AiNotConfiguredError } from "@/lib/ai";
import { toLessonText } from "./lesson-text";

/** An error whose message is safe to show the user. */
export class UserError extends Error {}

/** The signed-in teacher, if assigned to this course; throws otherwise. */
export async function teacherForCourse(courseId: string) {
  const user = await requireRole("teacher");
  const supabase = await createClient();
  const { data } = await supabase
    .from("course_teachers")
    .select("course_id")
    .eq("teacher_id", user.id)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!data) throw new UserError("You don't teach this course.");
  return { user, supabase };
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Lessons of this course as plain text, in the order given. */
export async function loadLessons(supabase: Supabase, courseId: string, lessonIds: string[]) {
  if (lessonIds.length === 0) return [];
  const { data } = await supabase
    .from("lessons")
    .select("id, title, body")
    .eq("course_id", courseId)
    .in("id", lessonIds);
  const byId = new Map((data ?? []).map((l) => [l.id as string, l]));
  return lessonIds.flatMap((id) => {
    const l = byId.get(id);
    return l ? [toLessonText(l as { id: string; title: string; body: string | null })] : [];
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
