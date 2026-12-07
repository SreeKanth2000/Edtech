"use server";

import { revalidatePath } from "next/cache";
import { errorMessage, teacherForCourse } from "@/lib/ai/teacher-access";

type Result = { ok: true } | { ok: false; error: string };

export async function createBatch(courseId: string, name: string): Promise<Result> {
  try {
    const { supabase } = await teacherForCourse(courseId);
    if (!name.trim()) return { ok: false, error: "Give the batch a name." };
    const { error } = await supabase.from("batches").insert({ course_id: courseId, name: name.trim() });
    if (error) return { ok: false, error: error.code === "23505" ? "A batch with that name already exists." : error.message };
    revalidatePath(`/teach/courses/${courseId}/batches`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteBatch(courseId: string, batchId: string): Promise<Result> {
  try {
    const { supabase } = await teacherForCourse(courseId);
    const { error } = await supabase.from("batches").delete().eq("id", batchId).eq("course_id", courseId);
    if (error) return { ok: false, error: error.message };
    revalidatePath(`/teach/courses/${courseId}/batches`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Adds or removes one enrolled student from a batch. */
export async function setMember(courseId: string, batchId: string, studentId: string, member: boolean): Promise<Result> {
  try {
    const { supabase } = await teacherForCourse(courseId);
    const { data: enrolled } = await supabase
      .from("enrolments")
      .select("id")
      .eq("course_id", courseId)
      .eq("student_id", studentId)
      .maybeSingle();
    if (member && !enrolled) return { ok: false, error: "That student isn't enrolled in this course." };
    const { error } = member
      ? await supabase.from("batch_members").upsert({ batch_id: batchId, student_id: studentId })
      : await supabase.from("batch_members").delete().eq("batch_id", batchId).eq("student_id", studentId);
    if (error) return { ok: false, error: error.message };
    revalidatePath(`/teach/courses/${courseId}/batches`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
