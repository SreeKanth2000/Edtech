"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { after } from "next/server";
import { runAiReview } from "@/lib/attempt-review";
import { requireRole } from "@/lib/auth";
import { verifyUploads } from "@/lib/student-uploads";
import { createClient } from "@/lib/supabase/server";

/**
 * Submits the student's one attempt. Auto-marking happens in the database
 * (submit_assessment), so answers never reach the browser first. Photos or
 * PDFs of handwritten answers, already uploaded by the browser to the
 * student's own folder in the private Cloudflare R2 bucket, are checked there
 * and attached for the teacher to mark. The AI then reviews the attempt in
 * the background; only the teacher sees that review, and the student sees
 * nothing until the teacher publishes the result.
 */
export async function submitAssessment(
  slug: string,
  assessmentId: string,
  answers: Record<string, string>,
  upload?: { uploadId: string; files: { name: string; key: string }[] },
): Promise<{ ok: true; warning?: string } | { ok: false; error: string }> {
  try {
    const user = await requireRole("student");
    const supabase = await createClient();
    const clean = Object.fromEntries(
      Object.entries(answers)
        .filter(([k, v]) => typeof k === "string" && typeof v === "string")
        .map(([k, v]) => [k, v.slice(0, 2000)]),
    );
    // Check the uploads before submitting, so a bad file can be fixed first.
    const checked = await verifyUploads(user.id, "tests", upload?.uploadId ?? "", upload?.files ?? []);
    if (!checked.ok) return checked;
    const rows = checked.rows;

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
