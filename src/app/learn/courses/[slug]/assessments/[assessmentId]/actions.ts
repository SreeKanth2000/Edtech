"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { after } from "next/server";
import { publishAutoGrade, runAiReview } from "@/lib/attempt-review";
import { requireRole } from "@/lib/auth";
import { verifyUploads } from "@/lib/student-uploads";
import { getDb } from "@/db";
import { SubmitError, startPaper, submitAttempt } from "@/lib/data/assessments";

/**
 * Submits the student's one attempt. Auto-marking happens on the server
 * (lib/data/assessments submitAttempt), so answers never reach the browser first. Photos or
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
    const clean = Object.fromEntries(
      Object.entries(answers)
        .filter(([k, v]) => typeof k === "string" && typeof v === "string")
        .map(([k, v]) => [k, v.slice(0, 2000)]),
    );
    // Check the uploads before submitting, so a bad file can be fixed first.
    const checked = await verifyUploads(user.id, "tests", upload?.uploadId ?? "", upload?.files ?? []);
    if (!checked.ok) return checked;
    const rows = checked.rows;

    let attemptId: string;
    try {
      attemptId = await submitAttempt(getDb(), { id: user.id, role: user.role }, assessmentId, clean, rows);
    } catch (err) {
      if (err instanceof SubmitError) return { ok: false, error: err.message };
      throw err;
    }
    const warning: string | undefined = undefined;
    // Multiple choice and true/false only: marked from the answer key at once.
    await publishAutoGrade(attemptId).catch((e) => console.error("Auto grade failed", e));

    revalidatePath(`/learn/courses/${slug}/assessments/${assessmentId}`);
    revalidatePath(`/learn/courses/${slug}`);
    revalidatePath("/teach/grading");
    revalidatePath("/teach");
    revalidatePath("/learn/assignments");
    after(() => runAiReview(attemptId));
    return { ok: true, warning };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

/** Starts the student's timed paper: their clock runs from now (never past the close time). */
export async function beginPaper(slug: string, assessmentId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const user = await requireRole("student");
    const paper = await startPaper(getDb(), { id: user.id, role: user.role }, assessmentId);
    if (!paper) return { ok: false, error: "This quiz isn't open for you right now." };
    revalidatePath(`/learn/courses/${slug}/assessments/${assessmentId}`);
    return { ok: true };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
