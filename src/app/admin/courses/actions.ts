"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { QUALIFICATIONS } from "./qualifications";

export type CourseFormState = { error?: string; message?: string } | null;

const detailsSchema = z.object({
  title: z.string().trim().min(2, "Enter a title").max(200, "Title is too long"),
  summary: z.string().trim().max(300, "Keep the summary under 300 characters"),
  description: z.string().trim().max(5000, "Keep the description under 5,000 characters"),
  qualificationId: z.union([z.enum(QUALIFICATIONS.map((q) => q.id) as [string, ...string[]]), z.literal("")]),
  price: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{1,6}$/.test(v), "Price must be a whole number of rupees (or blank for free)"),
});

function revalidateCourse(courseId: string) {
  revalidatePath("/admin/courses");
  revalidatePath(`/admin/courses/${courseId}`);
  revalidatePath("/learn", "layout");
  revalidatePath("/teach", "layout");
  revalidatePath("/");
}

/** Admin only: edits a course's title, summary, description, qualification and price. */
export async function updateCourseDetails(courseId: string, _: CourseFormState, form: FormData): Promise<CourseFormState> {
  try {
    await requireRole("admin");
    const parsed = detailsSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return { error: parsed.error.issues[0].message };
    const d = parsed.data;

    const supabase = await createClient();
    const { error } = await supabase
      .from("courses")
      .update({
        title: d.title,
        summary: d.summary,
        description: d.description,
        qualification_id: d.qualificationId || null,
        price_paise: d.price === "" ? 0 : Number(d.price) * 100,
      })
      .eq("id", courseId);
    if (error) {
      console.error(error);
      return { error: "Couldn't save the course. Please try again." };
    }
    revalidateCourse(courseId);
    return { message: "Course details saved." };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { error: "Something went wrong. Please try again." };
  }
}

/** Admin only: publishes a course (students can see it) or moves it back to draft. */
export async function setCourseStatus(courseId: string, status: "published" | "draft"): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireRole("admin");
    if (status !== "published" && status !== "draft") return { ok: false, error: "Unknown status." };
    const supabase = await createClient();
    const { error } = await supabase.from("courses").update({ status }).eq("id", courseId);
    if (error) {
      console.error(error);
      return { ok: false, error: "Couldn't change the status. Please try again." };
    }
    revalidateCourse(courseId);
    return { ok: true };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
