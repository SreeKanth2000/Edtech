"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { DOUBT_FILE_MAX_BYTES, DOUBT_FILE_MAX_COUNT, DOUBT_FILE_TYPES } from "@/lib/doubt-files";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Posts a doubt for one of the student's courses, optionally about a lesson,
 * with files the browser has already uploaded to the student's own folder
 * {student_id}/{uploadId}/ in the private "doubts" bucket. Each file is
 * checked against storage before it is attached.
 */
export async function postDoubt(input: {
  courseId: string;
  lessonId: string | null;
  question: string;
  uploadId: string;
  files: { name: string; path: string }[];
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
    const attachments: { storage_path: string; file_name: string; content_type: string; size_bytes: number }[] = [];
    if (input.files.length > 0) {
      if (!UUID.test(input.uploadId)) return { ok: false, error: "Upload failed. Please attach the files again." };
      const folder = `${user.id}/${input.uploadId}`;
      const { data: stored, error: listErr } = await supabase.storage.from("doubts").list(folder, { limit: 100 });
      if (listErr) throw listErr;
      for (const f of input.files) {
        const objectName = f.path.startsWith(`${folder}/`) ? f.path.slice(folder.length + 1) : "";
        const obj = (stored ?? []).find((s) => s.name === objectName);
        const type = (obj?.metadata as { mimetype?: string } | undefined)?.mimetype ?? "";
        const size = Number((obj?.metadata as { size?: number } | undefined)?.size ?? 0);
        if (!obj || objectName.includes("/")) return { ok: false, error: `"${f.name}" didn't upload. Please attach it again.` };
        if (!DOUBT_FILE_TYPES[type]) return { ok: false, error: `"${f.name}" isn't an image, PDF or Word document.` };
        if (!(size > 0) || size > DOUBT_FILE_MAX_BYTES) return { ok: false, error: `"${f.name}" must be 10 MB or smaller.` };
        attachments.push({ storage_path: f.path, file_name: f.name.slice(0, 200), content_type: type, size_bytes: size });
      }
    }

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
