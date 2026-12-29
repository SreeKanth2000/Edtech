"use server";

import { revalidatePath } from "next/cache";
import {
  explainAnswer,
  regenerateQuestion as regenerateOne,
  type Difficulty,
  type QuestionType,
} from "@/lib/ai";
import { runAiReview } from "@/lib/attempt-review";
import { aiModel } from "@/lib/ai";
import { meteredAi } from "@/lib/ai-run";
import { and, count, eq, inArray, isNull, ne } from "drizzle-orm";
import { t, type Db } from "@/db";
import { canGradeStudent, canReleaseSheet } from "@/lib/permissions";
import { publishAssessmentTo } from "@/lib/data/publish";
import { releaseDueResults, releaseSheetForBatches } from "@/lib/data/assessments";
import type { PublishInput } from "@/lib/quiz-window";
import { defaultAssessmentTitle, isAssessmentKind, type AssessmentKind } from "@/lib/assessment-kinds";
import { errorMessage, loadLessons, teacherForCourse, UserError } from "@/lib/teaching/access";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const TYPES: QuestionType[] = ["mcq", "true_false", "short_answer"];
const LEVELS: Difficulty[] = ["easy", "medium", "hard"];

const Q = t.assessmentQuestions;
const A = t.assessments;

/** A batch id is accepted only if it belongs to this course. */
async function checkBatch(db: Db, courseId: string, batchId: string | null) {
  if (!batchId) return null;
  const data = await db.select({ id: t.batches.id }).from(t.batches).where(and(eq(t.batches.id, batchId), eq(t.batches.courseId, courseId))).get();
  if (!data) throw new UserError("That batch isn't part of this course.");
  return batchId;
}

/** Only lessons from the chosen section of this course. */
async function lessonsInSection(db: Db, courseId: string, chapterId: string, lessonIds: string[]) {
  const chapter = await db.select({ id: t.chapters.id }).from(t.chapters).where(and(eq(t.chapters.id, chapterId), eq(t.chapters.courseId, courseId))).get();
  if (!chapter) throw new UserError("Choose a section of this course.");
  if (lessonIds.length === 0) return [];
  const data = await db.select({ id: t.lessons.id }).from(t.lessons).where(and(eq(t.lessons.chapterId, chapterId), inArray(t.lessons.id, lessonIds)));
  return data.map((l) => l.id);
}

const defaultTitle = defaultAssessmentTitle;


/** An empty draft the teacher fills in by hand. No AI involved. */
export async function createAssessment(input: {
  courseId: string;
  chapterId: string;
  lessonIds: string[];
  batchId: string | null;
  kind: AssessmentKind;
  title: string;
}): Promise<Result<{ id: string }>> {
  try {
    const { user, db } = await teacherForCourse(input.courseId);
    if (!isAssessmentKind(input.kind)) return { ok: false, error: "Choose quiz, test or assessment." };
    const lessonIds = await lessonsInSection(db, input.courseId, input.chapterId, input.lessonIds);
    const batchId = await checkBatch(db, input.courseId, input.batchId);
    const [created] = await db
      .insert(A)
      .values({
        courseId: input.courseId,
        chapterId: input.chapterId,
        batchId,
        kind: input.kind,
        title: input.title.trim() || defaultTitle(input.kind),
        status: "draft",
        lessonIds,
        settings: { manual: true },
        createdBy: user.id,
      })
      .returning({ id: A.id });
    revalidatePath(`/teach/courses/${input.courseId}/tests`);
    return { ok: true, id: created.id };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

async function loadAssessment(courseId: string, assessmentId: string) {
  const ctx = await teacherForCourse(courseId);
  const a = await ctx.db.select({ id: A.id, lesson_ids: A.lessonIds }).from(A).where(and(eq(A.id, assessmentId), eq(A.courseId, courseId))).get();
  if (!a) throw new UserError("Assessment not found.");
  return { ...ctx, assessment: a };
}

const path = (courseId: string, assessmentId: string) => `/teach/courses/${courseId}/tests/${assessmentId}`;

export async function regenerateQuestion(courseId: string, assessmentId: string, questionId: string): Promise<Result> {
  try {
    const { user, db, assessment } = await loadAssessment(courseId, assessmentId);
    const all = await db.select({ id: Q.id, type: Q.type, difficulty: Q.difficulty, prompt: Q.prompt }).from(Q).where(eq(Q.assessmentId, assessmentId));
    const target = all.find((q) => q.id === questionId);
    if (!target) return { ok: false, error: "Question not found." };

    const lessons = await loadLessons(db, courseId, assessment.lesson_ids);
    const run = await meteredAi(db, { teacherId: user.id, courseId, tool: "replace_question", model: aiModel(), maxTokens: 1600 }, (onUsage) =>
      regenerateOne({
        userId: user.id,
        lessons,
        type: target.type as QuestionType,
        difficulty: target.difficulty as Difficulty,
        replacing: target.prompt as string,
        others: all.filter((x) => x.id !== questionId).map((x) => x.prompt),
        onUsage,
      }),
    );
    if (!run.ok) return { ok: false, error: run.message };
    const { source_lesson_id, ...fields } = run.value;
    await db.update(Q).set({ ...fields, sourceLessonId: source_lesson_id }).where(and(eq(Q.id, questionId), eq(Q.assessmentId, assessmentId)));
    revalidatePath(path(courseId, assessmentId));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function writeExplanation(courseId: string, assessmentId: string, questionId: string): Promise<Result> {
  try {
    const { user, db, assessment } = await loadAssessment(courseId, assessmentId);
    const q = await db.select({ prompt: Q.prompt, type: Q.type, options: Q.options, answer: Q.answer }).from(Q).where(and(eq(Q.id, questionId), eq(Q.assessmentId, assessmentId))).get();
    if (!q) return { ok: false, error: "Question not found." };
    const options = (q.options as { id: string; label: string }[]) ?? [];
    const answer = q.type === "short_answer" ? (q.answer as string) : (options.find((o) => o.id === q.answer)?.label ?? q.answer);

    const lessons = await loadLessons(db, courseId, assessment.lesson_ids);
    const run = await meteredAi(db, { teacherId: user.id, courseId, tool: "explanation", model: aiModel(), maxTokens: 300 }, (onUsage) =>
      explainAnswer({ userId: user.id, lessons, prompt: q.prompt as string, answer: answer as string, onUsage }),
    );
    if (!run.ok) return { ok: false, error: run.message };
    const explanation = run.value;
    await db.update(Q).set({ explanation }).where(and(eq(Q.id, questionId), eq(Q.assessmentId, assessmentId)));
    revalidatePath(path(courseId, assessmentId));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export type QuestionInput = {
  type: QuestionType;
  difficulty: Difficulty;
  prompt: string;
  options: { id: string; label: string }[];
  answer: string;
  explanation: string;
  marks: number;
};

function validate(q: QuestionInput): string | null {
  if (!TYPES.includes(q.type) || !LEVELS.includes(q.difficulty)) return "Invalid question type or difficulty.";
  if (!q.prompt.trim()) return "Write the question.";
  if (!q.answer.trim()) return "Set the correct answer.";
  if (q.type === "mcq") {
    if (q.options.filter((o) => o.label.trim()).length < 2) return "Give at least two options.";
    if (!q.options.some((o) => o.id === q.answer && o.label.trim())) return "Mark one option as correct.";
  }
  return null;
}

function normalise(q: QuestionInput) {
  return {
    type: q.type,
    difficulty: q.difficulty,
    prompt: q.prompt.trim(),
    options:
      q.type === "true_false"
        ? [{ id: "true", label: "True" }, { id: "false", label: "False" }]
        : q.type === "mcq"
          ? q.options.filter((o) => o.label.trim()).map((o) => ({ id: o.id, label: o.label.trim() }))
          : [],
    answer: q.answer.trim(),
    explanation: q.explanation.trim() || null,
    marks: Math.min(Math.max(Math.round(q.marks) || 1, 1), 20),
  };
}

export async function saveQuestion(courseId: string, assessmentId: string, questionId: string, q: QuestionInput): Promise<Result> {
  try {
    const { db } = await loadAssessment(courseId, assessmentId);
    const invalid = validate(q);
    if (invalid) return { ok: false, error: invalid };
    await db.update(Q).set(normalise(q)).where(and(eq(Q.id, questionId), eq(Q.assessmentId, assessmentId)));
    revalidatePath(path(courseId, assessmentId));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function addQuestion(courseId: string, assessmentId: string, q: QuestionInput): Promise<Result> {
  try {
    const { db } = await loadAssessment(courseId, assessmentId);
    const invalid = validate(q);
    if (invalid) return { ok: false, error: invalid };
    const [n] = await db.select({ n: count() }).from(Q).where(eq(Q.assessmentId, assessmentId));
    await db.insert(Q).values({ ...normalise(q), assessmentId, position: n?.n ?? 0 });
    revalidatePath(path(courseId, assessmentId));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteQuestion(courseId: string, assessmentId: string, questionId: string): Promise<Result> {
  try {
    const { db } = await loadAssessment(courseId, assessmentId);
    await db.delete(Q).where(and(eq(Q.id, questionId), eq(Q.assessmentId, assessmentId)));
    revalidatePath(path(courseId, assessmentId));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Back to draft: students no longer see it (attempts already made stay). Publishing goes through publishAssessment. */
export async function setAssessmentStatus(courseId: string, assessmentId: string, status: "draft"): Promise<Result> {
  try {
    const { db } = await loadAssessment(courseId, assessmentId);
    if (status !== "draft") return { ok: false, error: "Choose batches and times to publish." };
    await db.update(A).set({ status, publishedAt: null }).where(and(eq(A.id, assessmentId), eq(A.courseId, courseId)));
    await db.delete(t.assessmentBatches).where(eq(t.assessmentBatches.assessmentId, assessmentId));
    revalidatePath(path(courseId, assessmentId));
    revalidatePath(`/teach/courses/${courseId}/tests`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Publish to the chosen batches, open from/until the chosen times, with an optional time limit and pool. */
export async function publishAssessment(courseId: string, assessmentId: string, input: PublishInput): Promise<Result> {
  try {
    const { db, actor } = await loadAssessment(courseId, assessmentId);
    const res = await publishAssessmentTo(db, actor, courseId, assessmentId, input);
    if (!res.ok) return res;
    revalidatePath(path(courseId, assessmentId));
    revalidatePath(`/teach/courses/${courseId}/tests`);
    revalidatePath("/learn", "layout");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Title and quiz/test/assessment type (batches and times are chosen with Publish). */
export async function updateAssessment(
  courseId: string,
  assessmentId: string,
  input: { title: string; kind: AssessmentKind },
): Promise<Result> {
  try {
    const { db } = await loadAssessment(courseId, assessmentId);
    if (!input.title.trim()) return { ok: false, error: "Give the assessment a title." };
    if (!isAssessmentKind(input.kind)) return { ok: false, error: "Choose quiz, test or assessment." };
    await db.update(A).set({ title: input.title.trim().slice(0, 200), kind: input.kind }).where(and(eq(A.id, assessmentId), eq(A.courseId, courseId)));
    revalidatePath(path(courseId, assessmentId));
    revalidatePath(`/teach/courses/${courseId}/tests`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Deletes the assessment with its questions and any student attempts. */
export async function deleteAssessment(courseId: string, assessmentId: string): Promise<Result> {
  try {
    const { db } = await loadAssessment(courseId, assessmentId);
    await db.delete(A).where(and(eq(A.id, assessmentId), eq(A.courseId, courseId)));
    revalidatePath(`/teach/courses/${courseId}/tests`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/**
 * Saves a teacher's marks and comments for one attempt. With publish ("Confirm marks"), the marks
 * are confirmed. The student always sees their overall mark; the corrected sheet (marks per question,
 * correct answers, feedback) reaches them straight away with release "now", otherwise once it has
 * closed for everyone (or results are released for their batch).
 * loadAssessment checks the teacher teaches this course; each question's
 * marks must be within its maximum.
 */
export async function gradeAttempt(
  courseId: string,
  assessmentId: string,
  attemptId: string,
  marks: Record<string, { marks: number; comment: string }>,
  comment: string,
  publish: boolean,
  release: "now" | "close" = "close",
): Promise<Result> {
  try {
    const { db, user, actor } = await loadAssessment(courseId, assessmentId);
    const attempt = await db
      .select({ id: t.assessmentAttempts.id, studentId: t.assessmentAttempts.studentId })
      .from(t.assessmentAttempts)
      .where(and(eq(t.assessmentAttempts.id, attemptId), eq(t.assessmentAttempts.assessmentId, assessmentId)))
      .get();
    // Only the teacher of the student's batch marks their work.
    if (!attempt || !(await canGradeStudent(db, actor, { studentId: attempt.studentId, courseId }))) return { ok: false, error: "Attempt not found." };

    const clean: Record<string, { marks: number; comment: string }> = {};
    for (const [qid, m] of Object.entries(marks)) {
      const n = Number(m?.marks);
      if (!Number.isFinite(n) || n < 0) return { ok: false, error: "Marks must be 0 or more." };
      clean[qid] = { marks: Math.round(n * 2) / 2, comment: String(m?.comment ?? "").slice(0, 1000) };
    }

    // grade_attempt: every question's marks between 0 and its maximum; totals computed here.
    const questions = await db.select({ id: Q.id, marks: Q.marks }).from(Q).where(eq(Q.assessmentId, assessmentId));
    const questionMarks: Record<string, { marks: number; comment: string | null }> = {};
    let total = 0;
    let max = 0;
    for (const q of questions) {
      const m = clean[q.id]?.marks ?? 0;
      if (m < 0 || m > q.marks) return { ok: false, error: `Marks for each question must be between 0 and its maximum (${q.marks})` };
      questionMarks[q.id] = { marks: m, comment: clean[q.id]?.comment.trim().slice(0, 1000) || null };
      total += m;
      max += q.marks;
    }
    const G = t.attemptGrades;
    const values = {
      questionMarks,
      finalScore: total,
      finalMax: max,
      teacherComment: comment.trim().slice(0, 2000) || null,
      gradedBy: user.id,
      gradedAt: new Date(),
    };
    // Saved without confirming: kept as the teacher's draft marks (not counted as confirmed).
    // Confirmed with "Show the corrected sheet now": released to this student at once.
    const confirmed = publish ? (release === "now" ? { ...values, sheetReleasedAt: values.gradedAt } : values) : { ...values, gradedBy: null };
    // The student's overall mark changes at once; whether their corrected sheet is released is kept
    // as it was (and released now if it is already due).
    await db.insert(G).values({ attemptId, ...confirmed, publishedAt: null }).onConflictDoUpdate({ target: G.attemptId, set: confirmed });
    await releaseDueResults(db, new Date(), assessmentId);
    revalidatePath(`${path(courseId, assessmentId)}/attempts/${attemptId}`);
    revalidatePath(path(courseId, assessmentId));
    revalidatePath("/teach/grading");
    revalidatePath("/teach");
    revalidatePath("/learn", "layout");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/**
 * Confirms, in one go, every marked attempt of one batch that the teacher hasn't confirmed yet (the AI's
 * or the automatic marks, as they stand), and says when those students get their corrected sheets:
 * "now", or after the closing time ("close"). With "now", sheets already confirmed in the batch are
 * released too. Attempts still being marked are left in the queue. Only the batch's own teacher (or
 * an admin) may do this.
 */
export async function confirmBatchMarks(
  courseId: string,
  assessmentId: string,
  batchId: string,
  release: "now" | "close",
): Promise<Result<{ confirmed: number; released: number; waiting: number }>> {
  try {
    const { db, user, actor } = await loadAssessment(courseId, assessmentId);
    if (!(await canReleaseSheet(db, actor, { courseId, batchId }))) return { ok: false, error: "Choose a batch you teach." };
    const G = t.attemptGrades;
    const AT = t.assessmentAttempts;
    const rows = await db
      .select({ id: AT.id, graded: G.attemptId, by: G.gradedBy, sheet: G.sheetReleasedAt })
      .from(AT)
      .innerJoin(t.enrolments, and(eq(t.enrolments.studentId, AT.studentId), eq(t.enrolments.courseId, courseId), eq(t.enrolments.batchId, batchId)))
      .leftJoin(G, eq(G.attemptId, AT.id))
      .where(eq(AT.assessmentId, assessmentId));
    const now = new Date();
    const toConfirm = rows.filter((r) => r.graded && !r.by).map((r) => r.id);
    const waiting = rows.filter((r) => !r.graded).length;
    if (toConfirm.length) {
      await db
        .update(G)
        .set({ gradedBy: user.id, gradedAt: now, ...(release === "now" ? { sheetReleasedAt: now } : {}) })
        .where(and(inArray(G.attemptId, toConfirm), isNull(G.gradedBy)));
    }
    const toRelease = release === "now" ? rows.filter((r) => r.graded && !r.sheet).map((r) => r.id) : [];
    if (toRelease.length) await db.update(G).set({ sheetReleasedAt: now }).where(and(inArray(G.attemptId, toRelease), isNull(G.sheetReleasedAt)));
    await releaseDueResults(db, now, assessmentId);
    revalidatePath(path(courseId, assessmentId));
    revalidatePath("/teach/grading");
    revalidatePath("/teach");
    revalidatePath("/learn", "layout");
    return { ok: true, confirmed: toConfirm.length, released: toRelease.length, waiting };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/**
 * "Release corrected sheet" for some of this quiz's batches (only ones this teacher teaches): their
 * students see their marked answers, the correct answers and the feedback now, before it closes.
 * Marks not confirmed yet are released as the AI marked them and stay in the grading queue.
 * A quiz posted before batch lists existed (no batches listed) is released for everyone.
 */
export async function releaseCorrectedSheet(courseId: string, assessmentId: string, batchIds: string[]): Promise<Result<{ count: number }>> {
  try {
    const { db, actor } = await loadAssessment(courseId, assessmentId);
    const now = new Date();
    const listed = await db.select({ id: t.assessmentBatches.batchId }).from(t.assessmentBatches).where(eq(t.assessmentBatches.assessmentId, assessmentId));
    if (listed.length === 0) {
      await db.update(A).set({ resultsReleasedAt: now }).where(and(eq(A.id, assessmentId), eq(A.courseId, courseId)));
      await releaseDueResults(db, now, assessmentId);
    } else {
      const done = await releaseSheetForBatches(db, actor, assessmentId, batchIds, now);
      if (done.length === 0) return { ok: false, error: "Choose a batch you teach that this was posted to." };
    }
    const G = t.attemptGrades;
    const [released] = await db
      .select({ n: count() })
      .from(G)
      .innerJoin(t.assessmentAttempts, eq(t.assessmentAttempts.id, G.attemptId))
      .where(and(eq(t.assessmentAttempts.assessmentId, assessmentId), eq(G.publishedAt, now)));
    revalidatePath(path(courseId, assessmentId));
    revalidatePath("/teach/grading");
    revalidatePath("/teach");
    revalidatePath("/learn", "layout");
    return { ok: true, count: Number(released?.n ?? 0) };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/**
 * Runs the AI review for one attempt of this teacher's course: the first time,
 * or again (again only when it isn't running right now). Waits for it, so
 * the page shows the result when this returns.
 */
export async function reviewAttempt(courseId: string, assessmentId: string, attemptId: string, again: boolean): Promise<Result> {
  try {
    const { db, actor } = await loadAssessment(courseId, assessmentId);
    const attempt = await db
      .select({ id: t.assessmentAttempts.id, studentId: t.assessmentAttempts.studentId })
      .from(t.assessmentAttempts)
      .where(and(eq(t.assessmentAttempts.id, attemptId), eq(t.assessmentAttempts.assessmentId, assessmentId)))
      .get();
    // Only the teacher of the student's batch marks their work.
    if (!attempt || !(await canGradeStudent(db, actor, { studentId: attempt.studentId, courseId }))) return { ok: false, error: "Attempt not found." };
    if (again) {
      // Teacher checked above; the review table is written only by the server.
      const R = t.attemptAiReviews;
      await db.update(R).set({ status: "pending", updatedAt: new Date() }).where(and(eq(R.attemptId, attemptId), ne(R.status, "running")));
    }
    await runAiReview(attemptId, actor.role === "teacher" ? actor.id : null);
    revalidatePath(`${path(courseId, assessmentId)}/attempts/${attemptId}`);
    revalidatePath("/teach/grading");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
