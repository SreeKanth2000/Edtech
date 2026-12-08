"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { DOUBT_FILE_MAX_COUNT } from "@/lib/doubt-files";
import { verifyUploads } from "@/lib/student-uploads";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };

/**
 * Posts a doubt for one of the student's courses, optionally about a lesson,
 * with files the browser has already uploaded to the student's own folder
 * in the private Cloudflare R2 bucket. Each file is checked there before it
 * is attached.
 */
export async function postDoubt(input: {
  courseId: string;
  lessonId: string | null;
  question: string;
  uploadId: string;
  files: { name: string; key: string }[];
}): Promise<Result> {
  try {
    const user = await requireRole("student");
    const supabase = await createClient();
    const question = input.question.trim();
    if (question.length < 3) return { ok: false, error: "Write your question." };
    if (question.length > 2000) return { ok: false, error: "Keep the question under 2,000 characters." };
    if (input.files.length > DOUBT_FILE_MAX_COUNT) return { ok: false, error: `Attach up to ${DOUBT_FILE_MAX_COUNT} files.` };

    const { data: enrolled } = await supabase
      .from("enrolments")
      .select("id")
      .eq("student_id", user.id)
      .eq("course_id", input.courseId)
      .maybeSingle();
    if (!enrolled) return { ok: false, error: "Choose one of your courses." };

    if (input.lessonId) {
      const { data: lesson } = await supabase
        .from("lessons")
        .select("id")
        .eq("id", input.lessonId)
        .eq("course_id", input.courseId)
        .maybeSingle();
      if (!lesson) return { ok: false, error: "That lesson isn't part of this course." };
    }

    // Confirm each file is in this student's upload folder, with an allowed type and size.
    const checked = await verifyUploads(user.id, "doubts", input.uploadId, input.files);
    if (!checked.ok) return checked;
    const attachments = checked.rows;

    const { data: doubt, error } = await supabase
      .from("doubts")
      .insert({ course_id: input.courseId, lesson_id: input.lessonId, student_id: user.id, question })
      .select("id")
      .single();
    if (error || !doubt) {
      console.error(error);
      return { ok: false, error: "Couldn't post your doubt. Please try again." };
    }

    if (attachments.length > 0) {
      const { error: attErr } = await supabase
        .from("doubt_attachments")
        .insert(attachments.map((a) => ({ ...a, doubt_id: doubt.id, uploaded_by: user.id })));
      if (attErr) {
        console.error(attErr);
        revalidatePath("/learn/doubts");
        return { ok: false, error: "Your doubt was posted, but the files couldn't be attached." };
      }
    }

    revalidatePath("/learn/doubts");
    return { ok: true };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
