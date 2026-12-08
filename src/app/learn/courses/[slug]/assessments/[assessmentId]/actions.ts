"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { after } from "next/server";
import { ANSWER_FILE_MAX_BYTES, ANSWER_FILE_MAX_COUNT, ANSWER_FILE_TYPES } from "@/lib/answer-files";
import { runAiReview } from "@/lib/attempt-review";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Submits the student's one attempt. Auto-marking happens in the database
 * (submit_assessment), so answers never reach the browser first. Photos or
 * PDFs of handwritten answers, already uploaded by the browser to the
 * student's own folder {student_id}/tests/{uploadId}/, are checked in storage
 * and attached for the teacher to mark. The AI then reviews the attempt in
 * the background; only the teacher sees that review, and the student sees
 * nothing until the teacher publishes the result.
 */
export async function submitAssessment(
  slug: string,
  assessmentId: string,
  answers: Record<string, string>,
  upload?: { uploadId: string; files: { name: string; path: string }[] },
): Promise<{ ok: true; warning?: string } | { ok: false; error: string }> {
  try {
    const user = await requireRole("student");
    const supabase = await createClient();
    const clean = Object.fromEntries(
      Object.entries(answers)
        .filter(([k, v]) => typeof k === "string" && typeof v === "string")
        .map(([k, v]) => [k, v.slice(0, 2000)]),
    );
    const files = upload?.files ?? [];
    if (files.length > ANSWER_FILE_MAX_COUNT) return { ok: false, error: `Attach up to ${ANSWER_FILE_MAX_COUNT} files.` };

    // Check the uploads before submitting, so a bad file can be fixed first.
    const rows: { storage_path: string; file_name: string; content_type: string; size_bytes: number }[] = [];
    if (files.length > 0) {
      if (!upload || !UUID.test(upload.uploadId)) return { ok: false, error: "Upload failed. Please attach the files again." };
      const folder = `${user.id}/tests/${upload.uploadId}`;
      const { data: stored, error: listErr } = await supabase.storage.from("submissions").list(folder, { limit: 100 });
      if (listErr) throw listErr;
      for (const f of files) {
        const objectName = f.path.startsWith(`${folder}/`) ? f.path.slice(folder.length + 1) : "";
        const obj = (stored ?? []).find((s) => s.name === objectName);
        const meta = (obj?.metadata ?? {}) as { mimetype?: string; size?: number };
        if (!obj || !objectName || objectName.includes("/")) return { ok: false, error: `"${f.name}" didn't upload. Please attach it again.` };
        if (!ANSWER_FILE_TYPES[meta.mimetype ?? ""]) return { ok: false, error: `"${f.name}" must be a photo (JPEG, PNG, WebP) or a PDF.` };
        const size = Number(meta.size ?? 0);
        if (!(size > 0) || size > ANSWER_FILE_MAX_BYTES) return { ok: false, error: `"${f.name}" must be 10 MB or smaller.` };
        rows.push({ storage_path: f.path, file_name: f.name.slice(0, 200), content_type: meta.mimetype!, size_bytes: size });
      }
    }

    const { data: attemptId, error } = await supabase.rpc("submit_assessment", { p_assessment: assessmentId, p_answers: clean });
    if (error || !attemptId) {
      const msg = error?.message ?? "";
      return {
        ok: false,
        error: /already submitted|not available/i.test(msg) ? msg : "Couldn't submit your answers. Please try again.",
      };
    }

    let warning: string | undefined;
    if (rows.length > 0) {
      const { error: fileErr } = await supabase
        .from("assessment_attempt_files")
        .insert(rows.map((r) => ({ ...r, attempt_id: attemptId as string })));
      if (fileErr) {
        console.error(fileErr);
        warning = "Your answers were submitted, but the uploaded pages couldn't be attached. Tell your teacher.";
      }
    }

    revalidatePath(`/learn/courses/${slug}/assessments/${assessmentId}`);
    revalidatePath(`/learn/courses/${slug}`);
    revalidatePath("/teach/grading");
    revalidatePath("/teach");
    after(() => runAiReview(attemptId as string));
    return { ok: true, warning };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
