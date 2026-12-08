import "server-only";
import { AiError, evaluateAttempt, isAiConfigured, type AnswerPage, type AttemptQuestion } from "@/lib/ai";
import { createAdminClient } from "@/lib/supabase/server";

/** Keeps one request well under the API's 32 MB limit once files are base64-encoded. */
const MAX_TOTAL_PAGE_BYTES = 18 * 1024 * 1024;

export const AI_REVIEW_NOT_SET_UP = "AI isn't set up yet, so this attempt wasn't reviewed. Mark it by hand.";

/**
 * Has the AI suggest marks and comments for one attempt and stores them in
 * attempt_ai_reviews, which only the course's teachers can read. Runs with the
 * service role, so callers must check who is asking first. Never throws: a
 * problem is saved as the review's error for the teacher to see.
 */
export async function runAiReview(attemptId: string): Promise<void> {
  const admin = createAdminClient();

  if (!isAiConfigured()) {
    await admin
      .from("attempt_ai_reviews")
      .upsert({ attempt_id: attemptId, status: "skipped", error: AI_REVIEW_NOT_SET_UP, updated_at: new Date().toISOString() });
    return;
  }

  // Only one review of an attempt at a time.
  const { data: claimed, error: claimErr } = await admin.rpc("claim_ai_review", { p_attempt: attemptId });
  if (claimErr) {
    console.error("claim_ai_review", claimErr);
    return;
  }
  if (!claimed) return;

  const finish = (fields: Record<string, unknown>) =>
    admin
      .from("attempt_ai_reviews")
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq("attempt_id", attemptId);

  try {
    const { data: attempt } = await admin
      .from("assessment_attempts")
      .select("id, assessment_id, answers")
      .eq("id", attemptId)
      .maybeSingle();
    if (!attempt) throw new AiError("The attempt no longer exists.");

    const [{ data: questions }, { data: files }] = await Promise.all([
      admin
        .from("assessment_questions")
        .select("id, type, prompt, options, answer, marks")
        .eq("assessment_id", attempt.assessment_id)
        .order("position"),
      admin
        .from("assessment_attempt_files")
        .select("storage_path, file_name, content_type, size_bytes")
        .eq("attempt_id", attemptId)
        .order("storage_path"),
    ]);

    const pages: AnswerPage[] = [];
    const notRead: string[] = [];
    let total = 0;
    for (const f of files ?? []) {
      const size = Number(f.size_bytes);
      if (total + size > MAX_TOTAL_PAGE_BYTES) {
        notRead.push(f.file_name as string);
        continue;
      }
      const { data: blob, error } = await admin.storage.from("submissions").download(f.storage_path as string);
      if (error || !blob) {
        notRead.push(f.file_name as string);
        continue;
      }
      total += size;
      pages.push({ name: f.file_name as string, mediaType: f.content_type as string, data: Buffer.from(await blob.arrayBuffer()) });
    }

    const review = await evaluateAttempt({
      questions: (questions ?? []) as AttemptQuestion[],
      answers: (attempt.answers as Record<string, string>) ?? {},
      pages,
    });
    // For a finished review, "error" holds notes for the teacher only.
    const skipped = [...review.notRead, ...notRead];
    await finish({
      status: "done",
      marks: review.marks,
      summary: review.summary,
      error:
        skipped.length > 0
          ? `The AI couldn't read: ${skipped.join(", ")}. Check ${skipped.length === 1 ? "this file" : "these files"} yourself.`
          : null,
    });
  } catch (err) {
    if (!(err instanceof AiError)) console.error("AI review failed", err);
    await finish({
      status: "failed",
      error: err instanceof AiError ? err.message : "The AI review didn't finish. Try again, or mark this attempt by hand.",
    });
  }
}
