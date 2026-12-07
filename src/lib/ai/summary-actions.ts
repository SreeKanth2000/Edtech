"use server";

import { unstable_rethrow } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { AiError } from "./client";
import { hashText, toLessonText } from "./content";
import { summarizeLesson, type LessonSummary } from "./generators";

type Result = { ok: true; summary: LessonSummary; generatedAt: string } | { ok: false; error: string };

/**
 * The AI summary of a lesson for anyone who can read the lesson. Cached per
 * lesson and rebuilt when the lesson text changes; only the course's teachers
 * can force a fresh one.
 */
export async function getLessonSummary(lessonId: string, refresh = false): Promise<Result> {
  try {
    const user = await getCurrentUser();
    if (!user) return { ok: false, error: "Please sign in." };

    // Reading through the user's session applies the lesson's access rules.
    const supabase = await createClient();
    const { data: lesson } = await supabase.from("lessons").select("id, title, body, course_id").eq("id", lessonId).maybeSingle();
    if (!lesson) return { ok: false, error: "Lesson not found." };

    const text = toLessonText(lesson as { id: string; title: string; body: string | null });
    const hash = hashText(text.text);
    const admin = createAdminClient();
    const { data: cached } = await admin.from("lesson_summaries").select("summary, source_hash, generated_at").eq("lesson_id", lessonId).maybeSingle();

    let canRefresh = false;
    if (refresh) {
      const { data: teaches } = await supabase
        .from("course_teachers")
        .select("course_id")
        .eq("course_id", lesson.course_id)
        .eq("teacher_id", user.id)
        .maybeSingle();
      canRefresh = !!teaches || user.role === "admin";
    }

    if (cached && cached.source_hash === hash && !canRefresh) {
      return { ok: true, summary: JSON.parse(cached.summary as string) as LessonSummary, generatedAt: cached.generated_at as string };
    }

    const summary = await summarizeLesson({ userId: user.id, lesson: text });
    const generatedAt = new Date().toISOString();
    await admin
      .from("lesson_summaries")
      .upsert({ lesson_id: lessonId, summary: JSON.stringify(summary), source_hash: hash, generated_at: generatedAt });
    return { ok: true, summary, generatedAt };
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof AiError) return { ok: false, error: err.message };
    console.error(err);
    return { ok: false, error: "Couldn't load the summary. Please try again." };
  }
}
