"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/** Grading happens in the database (submit_assessment), so answers never reach the browser first. */
export async function submitAssessment(slug: string, assessmentId: string, answers: Record<string, string>) {
  await requireRole("student");
  const supabase = await createClient();
  const clean = Object.fromEntries(
    Object.entries(answers)
      .filter(([k, v]) => typeof k === "string" && typeof v === "string")
      .map(([k, v]) => [k, v.slice(0, 2000)]),
  );
  const { error } = await supabase.rpc("submit_assessment", { p_assessment: assessmentId, p_answers: clean });
  if (error) return { ok: false as const, error: error.message };
  revalidatePath(`/learn/courses/${slug}/assessments/${assessmentId}`);
  revalidatePath(`/learn/courses/${slug}`);
  return { ok: true as const };
}
