"use server";

import { revalidatePath } from "next/cache";
import { generateFlashcards, generateLessonPlan, generateSlides, generateWorksheet } from "@/lib/ai";
import { errorMessage, loadLessons, teacherForCourse } from "@/lib/teaching/access";

const MATERIAL = { slides: generateSlides, worksheet: generateWorksheet, flashcards: generateFlashcards } as const;

type Result = { ok: true; id: string } | { ok: false; error: string };

export async function makeLessonPlan(input: { courseId: string; topic: string; minutes: number; level: string; lessonIds: string[] }): Promise<Result> {
  try {
    const { user, supabase } = await teacherForCourse(input.courseId);
    const minutes = Math.round(input.minutes);
    if (!input.topic.trim()) return { ok: false, error: "Enter a topic." };
    if (!(minutes >= 10 && minutes <= 240)) return { ok: false, error: "The time limit must be between 10 and 240 minutes." };
    const lessons = await loadLessons(supabase, input.courseId, input.lessonIds);
    const plan = await generateLessonPlan({ userId: user.id, topic: input.topic.trim(), minutes, level: input.level, lessons });
    const { data, error } = await supabase
      .from("teacher_generations")
      .insert({
        teacher_id: user.id,
        course_id: input.courseId,
        lesson_id: input.lessonIds[0] ?? null,
        kind: "lesson_plan",
        input: { topic: input.topic.trim(), minutes, level: input.level, lessonIds: input.lessonIds },
        output: plan,
      })
      .select("id")
      .single();
    if (error || !data) return { ok: false, error: error?.message ?? "Couldn't save the plan." };
    revalidatePath(`/teach/courses/${input.courseId}/ai-tools`);
    return { ok: true, id: data.id };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function makeMaterial(input: { courseId: string; kind: "slides" | "worksheet" | "flashcards"; lessonIds: string[] }): Promise<Result> {
  try {
    const { user, supabase } = await teacherForCourse(input.courseId);
    if (!Object.hasOwn(MATERIAL, input.kind)) return { ok: false, error: "Unknown material type." };
    if (input.lessonIds.length === 0) return { ok: false, error: "Choose at least one lesson." };
    const lessons = await loadLessons(supabase, input.courseId, input.lessonIds);
    const output = await MATERIAL[input.kind]({ userId: user.id, lessons });
    const { data, error } = await supabase
      .from("teacher_generations")
      .insert({
        teacher_id: user.id,
        course_id: input.courseId,
        lesson_id: input.lessonIds[0],
        kind: input.kind,
        input: { lessonIds: input.lessonIds },
        output,
      })
      .select("id")
      .single();
    if (error || !data) return { ok: false, error: error?.message ?? "Couldn't save the result." };
    revalidatePath(`/teach/courses/${input.courseId}/ai-tools`);
    return { ok: true, id: data.id };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
