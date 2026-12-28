import "server-only";
import { AiError, aiModel, evaluateAttempt, evaluateMaxTokens, isAiConfigured, type AnswerPage, type AttemptQuestion } from "@/lib/ai";
import { meteredAi } from "@/lib/ai-run";
import { readStoredFile } from "@/lib/student-uploads";
import { and, asc, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { getDb, t } from "@/db";
import { paperQuestionIds, releaseDueResults } from "@/lib/data/assessments";

/** Keeps one request well under the API's 32 MB limit once files are base64-encoded. */
const MAX_TOTAL_PAGE_BYTES = 18 * 1024 * 1024;

export const AI_REVIEW_NOT_SET_UP = "AI isn't set up yet, so this attempt wasn't reviewed. Mark it by hand.";

/**
 * Has the AI suggest marks and comments for one attempt and stores them in
 * attempt_ai_reviews, which only the course's teachers can read. Runs with the
 * server's own access, so callers must check who is asking first. Never throws: a
 * problem is saved as the review's error for the teacher to see.
 */
export async function runAiReview(attemptId: string, teacherId: string | null = null): Promise<void> {
  const db = getDb();
  const R = t.attemptAiReviews;

  if (!isAiConfigured()) {
    const skipped = { status: "skipped" as const, error: AI_REVIEW_NOT_SET_UP, updatedAt: new Date() };
    await db.insert(R).values({ attemptId, ...skipped }).onConflictDoUpdate({ target: R.attemptId, set: skipped });
    await publishAutoGrade(attemptId, null);
    return;
  }

  // claim_ai_review: only one review of an attempt at a time (a stuck one is retried after 3 minutes).
  await db.insert(R).values({ attemptId }).onConflictDoNothing();
  const claimed = await db
    .update(R)
    .set({ status: "running", error: null, updatedAt: new Date() })
    .where(
      and(
        eq(R.attemptId, attemptId),
        or(inArray(R.status, ["pending", "failed", "skipped"]), and(eq(R.status, "running"), lt(R.updatedAt, new Date(Date.now() - 3 * 60_000)))),
      ),
    )
    .returning({ id: R.attemptId });
  if (claimed.length === 0) return;

  const finish = (fields: Partial<typeof R.$inferInsert>) =>
    db.update(R).set({ ...fields, updatedAt: new Date() }).where(eq(R.attemptId, attemptId));

  try {
    const attempt = await db
      .select({ id: t.assessmentAttempts.id, assessment_id: t.assessmentAttempts.assessmentId, student_id: t.assessmentAttempts.studentId, answers: t.assessmentAttempts.answers, course_id: t.assessments.courseId })
      .from(t.assessmentAttempts)
      .innerJoin(t.assessments, eq(t.assessments.id, t.assessmentAttempts.assessmentId))
      .where(eq(t.assessmentAttempts.id, attemptId))
      .get();
    if (!attempt) throw new AiError("The attempt no longer exists.");

    const Q = t.assessmentQuestions;
    const F = t.assessmentAttemptFiles;
    const mine = await paperQuestionIds(db, attempt.assessment_id, attempt.student_id);
    const [allQuestions, files] = await Promise.all([
      db
        .select({ id: Q.id, type: Q.type, prompt: Q.prompt, options: Q.options, answer: Q.answer, marks: Q.marks })
        .from(Q)
        .where(eq(Q.assessmentId, attempt.assessment_id))
        .orderBy(asc(Q.position)),
      db
        .select({ storage_path: F.storagePath, file_name: F.fileName, content_type: F.contentType, size_bytes: F.sizeBytes })
        .from(F)
        .where(eq(F.attemptId, attemptId))
        .orderBy(asc(F.storagePath)),
    ]);
    // Only the questions on this student's own paper.
    const questions = mine ? allQuestions.filter((q) => mine.includes(q.id)) : allQuestions;

    // Multiple choice and true/false only: marked from the answer key, no AI request.
    if (!questions.some((q) => q.type === "short_answer")) {
      await finish({ status: "skipped", error: "Every question is multiple choice or true/false, so it was marked from the answer key without AI." });
      await publishAutoGrade(attemptId, null);
      return;
    }

    const pages: AnswerPage[] = [];
    const notRead: string[] = [];
    let total = 0;
    for (const f of files) {
      const size = Number(f.size_bytes);
      if (total + size > MAX_TOTAL_PAGE_BYTES) {
        notRead.push(f.file_name as string);
        continue;
      }
      const data = await readStoredFile(f.storage_path);
      if (!data) {
        notRead.push(f.file_name as string);
        continue;
      }
      total += size;
      pages.push({ name: f.file_name as string, mediaType: f.content_type as string, data });
    }

    // Each page image or PDF adds roughly 1,600 prompt tokens to the worst case.
    const run = await meteredAi(
      db,
      { teacherId, courseId: attempt.course_id, tool: "marking", model: aiModel(), maxTokens: evaluateMaxTokens(questions.length), promptTokens: 3000 + 1600 * pages.length },
      (onUsage) => evaluateAttempt({ questions: questions as AttemptQuestion[], answers: (attempt.answers as Record<string, string>) ?? {}, pages, onUsage }),
    );
    if (!run.ok) throw new AiError(`${run.message} Mark this attempt by hand.`);
    const review = run.value;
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
    await publishAutoGrade(attemptId, review.marks);
  } catch (err) {
    if (!(err instanceof AiError)) console.error("AI review failed", err);
    await finish({
      status: "failed",
      error: err instanceof AiError ? err.message : "The AI review didn't finish. Try again, or mark this attempt by hand.",
    });
    // Multiple-choice answers can still be marked without the AI.
    await publishAutoGrade(attemptId, null).catch((e) => console.error("Auto grade failed", e));
  }
}

/**
 * Marks the attempt automatically: by the AI against the mark scheme (or, without an AI review,
 * only when every question is multiple choice or true/false, from the answer key). Stored with no
 * grader ("Marked by AI"): the student sees the overall mark at once, and it waits in the grading
 * queue for the teacher to confirm or change. The corrected sheet (per-question marks, feedback,
 * correct answers) reaches the student only once released. A teacher's own grade is never replaced.
 */
export async function publishAutoGrade(attemptId: string, aiMarks: Record<string, { marks: number; comment: string }> | null = null): Promise<boolean> {
  const db = getDb();
  const attempt = await db
    .select({ assessmentId: t.assessmentAttempts.assessmentId, studentId: t.assessmentAttempts.studentId, answers: t.assessmentAttempts.answers })
    .from(t.assessmentAttempts)
    .where(eq(t.assessmentAttempts.id, attemptId))
    .get();
  if (!attempt) return false;
  const Q = t.assessmentQuestions;
  const mine = await paperQuestionIds(db, attempt.assessmentId, attempt.studentId);
  const questions = (await db.select({ id: Q.id, type: Q.type, answer: Q.answer, marks: Q.marks }).from(Q).where(eq(Q.assessmentId, attempt.assessmentId))).filter(
    (q) => !mine || mine.includes(q.id),
  );
  if (questions.length === 0) return false;
  const answers = (attempt.answers as Record<string, string>) ?? {};
  const objective = (type: string) => type === "mcq" || type === "true_false";
  // Without the AI, written answers wait for the teacher.
  if (!aiMarks && questions.some((q) => !objective(q.type))) return false;

  const questionMarks: Record<string, { marks: number; comment: string | null }> = {};
  let score = 0;
  let max = 0;
  for (const q of questions) {
    max += q.marks;
    const ai = aiMarks?.[q.id];
    const got = ai ? ai.marks : objective(q.type) && answers[q.id] === q.answer ? q.marks : 0;
    score += got;
    questionMarks[q.id] = { marks: got, comment: ai?.comment ?? (got > 0 ? "Correct." : "Not correct.") };
  }
  const G = t.attemptGrades;
  const now = new Date();
  const values = { questionMarks, finalScore: score, finalMax: max, teacherComment: null, gradedBy: null, gradedAt: now };
  await db
    .insert(G)
    .values({ attemptId, ...values, publishedAt: null })
    // Only an earlier AI grade is refreshed (its release stays as it was); a teacher's grade wins.
    .onConflictDoUpdate({ target: G.attemptId, set: values, setWhere: isNull(G.gradedBy) });
  // Marked after the sheet was already due (closed, or released for the batch): released now.
  await releaseDueResults(db, now, attempt.assessmentId);
  return true;
}
