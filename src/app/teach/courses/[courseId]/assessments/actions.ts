"use server";

import { revalidatePath } from "next/cache";
import {
  explainAnswer,
  generateQuestions,
  regenerateQuestion as regenerateOne,
  type Difficulty,
  type QuestionType,
} from "@/lib/ai";
import { runAiReview } from "@/lib/attempt-review";
import { and, count, eq, inArray, isNull, ne } from "drizzle-orm";
import { t, type Db } from "@/db";
import { canGradeStudent } from "@/lib/permissions";
import { myStudentIds } from "@/lib/data/batches";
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

const defaultTitle = (kind: "quiz" | "test") => (kind === "test" ? "Section test" : "Practice quiz");

export async function generateAssessment(input: {
  courseId: string;
  chapterId: string;
  lessonIds: string[];
  batchId: string | null;
  kind: "quiz" | "test";
  title: string;
  count: number;
  types: QuestionType[];
  mix: { easy: number; medium: number; hard: number };
}): Promise<Result<{ id: string; saved: number }>> {
  try {
    const { user, db } = await teacherForCourse(input.courseId);
    const types = input.types.filter((t) => TYPES.includes(t));
    const count = Math.min(Math.max(Math.round(input.count), 1), 30);
    if (types.length === 0) return { ok: false, error: "Choose at least one question type." };
    if (input.lessonIds.length === 0) return { ok: false, error: "Choose at least one lesson." };

    const lessonIds = await lessonsInSection(db, input.courseId, input.chapterId, input.lessonIds);
    const batchId = await checkBatch(db, input.courseId, input.batchId);
    const lessons = await loadLessons(db, input.courseId, lessonIds);

    // Generate first, so nothing is saved if generation fails (or AI isn't set up).
    const questions = await generateQuestions({
      userId: user.id,
      lessons,
      kind: input.kind,
      count,
      types,
      mix: input.mix,
    });

    const created = { id: crypto.randomUUID() };
    await db.batch([
      db.insert(A).values({
        id: created.id,
        courseId: input.courseId,
        chapterId: input.chapterId,
        batchId,
        kind: input.kind,
        title: input.title.trim() || defaultTitle(input.kind),
        status: "draft",
        lessonIds,
        settings: { count, types, mix: input.mix },
        createdBy: user.id,
      }),
      ...questions.map(({ source_lesson_id, ...q }, i) => db.insert(Q).values({ ...q, sourceLessonId: source_lesson_id, assessmentId: created.id, position: i })),
    ]);

    revalidatePath(`/teach/courses/${input.courseId}/assessments`);
    return { ok: true, id: created.id, saved: questions.length };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** An empty draft the teacher fills in by hand. No AI involved. */
export async function createAssessment(input: {
  courseId: string;
  chapterId: string;
  lessonIds: string[];
  batchId: string | null;
  kind: "quiz" | "test";
  title: string;
}): Promise<Result<{ id: string }>> {
  try {
    const { user, db } = await teacherForCourse(input.courseId);
    if (input.kind !== "quiz" && input.kind !== "test") return { ok: false, error: "Choose quiz or test." };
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
    revalidatePath(`/teach/courses/${input.courseId}/assessments`);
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

const path = (courseId: string, assessmentId: string) => `/teach/courses/${courseId}/assessments/${assessmentId}`;

export async function regenerateQuestion(courseId: string, assessmentId: string, questionId: string): Promise<Result> {
  try {
    const { user, db, assessment } = await loadAssessment(courseId, assessmentId);
    const all = await db.select({ id: Q.id, type: Q.type, difficulty: Q.difficulty, prompt: Q.prompt }).from(Q).where(eq(Q.assessmentId, assessmentId));
    const target = all.find((q) => q.id === questionId);
    if (!target) return { ok: false, error: "Question not found." };

    const lessons = await loadLessons(db, courseId, assessment.lesson_ids);
    const q = await regenerateOne({
      userId: user.id,
      lessons,
      type: target.type as QuestionType,
      difficulty: target.difficulty as Difficulty,
      replacing: target.prompt as string,
      others: all.filter((x) => x.id !== questionId).map((x) => x.prompt),
    });
    const { source_lesson_id, ...fields } = q;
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
    const explanation = await explainAnswer({ userId: user.id, lessons, prompt: q.prompt as string, answer: answer as string });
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

export async function setAssessmentStatus(courseId: string, assessmentId: string, status: "draft" | "published"): Promise<Result> {
  try {
    const { db } = await loadAssessment(courseId, assessmentId);
    if (status === "published") {
      const [n] = await db.select({ n: count() }).from(Q).where(eq(Q.assessmentId, assessmentId));
      if (!n?.n) return { ok: false, error: "Add at least one question before publishing." };
    }
    if (status !== "published" && status !== "draft") return { ok: false, error: "Unknown status." };
    await db.update(A).set({ status, publishedAt: status === "published" ? new Date() : null }).where(and(eq(A.id, assessmentId), eq(A.courseId, courseId)));
    revalidatePath(path(courseId, assessmentId));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Title, quiz/test and who it is for. */
export async function updateAssessment(
  courseId: string,
  assessmentId: string,
  input: { title: string; kind: "quiz" | "test"; batchId: string | null },
): Promise<Result> {
  try {
    const { db } = await loadAssessment(courseId, assessmentId);
    if (!input.title.trim()) return { ok: false, error: "Give the assessment a title." };
    if (input.kind !== "quiz" && input.kind !== "test") return { ok: false, error: "Choose quiz or test." };
    const batchId = await checkBatch(db, courseId, input.batchId);
    await db.update(A).set({ title: input.title.trim().slice(0, 200), kind: input.kind, batchId }).where(and(eq(A.id, assessmentId), eq(A.courseId, courseId)));
    revalidatePath(path(courseId, assessmentId));
    revalidatePath(`/teach/courses/${courseId}/assessments`);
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
    revalidatePath(`/teach/courses/${courseId}/assessments`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/**
 * Saves a teacher's marks and comments for one attempt; with publish, the
 * student can then see their mark, the comments and the answer key.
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
    await db
      .insert(G)
      .values({ attemptId, ...values, publishedAt: publish ? new Date() : null })
      .onConflictDoUpdate({ target: G.attemptId, set: publish ? { ...values, publishedAt: new Date() } : values });
    revalidatePath(`${path(courseId, assessmentId)}/attempts/${attemptId}`);
    revalidatePath(path(courseId, assessmentId));
    revalidatePath("/teach/grading");
    revalidatePath("/teach");
    if (publish) revalidatePath("/learn", "layout");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Publishes every marked attempt of this assessment, from this teacher's batches, that isn't published yet. */
export async function publishResults(courseId: string, assessmentId: string): Promise<Result<{ count: number }>> {
  try {
    const { db, user } = await loadAssessment(courseId, assessmentId);
    const G = t.attemptGrades;
    // Only this teacher's own batches' students.
    const mine = await myStudentIds(db, user.id, courseId);
    const ids = mine.length
      ? await db
          .select({ id: t.assessmentAttempts.id })
          .from(t.assessmentAttempts)
          .where(and(eq(t.assessmentAttempts.assessmentId, assessmentId), inArray(t.assessmentAttempts.studentId, mine)))
      : [];
    const data = ids.length
      ? (await db.update(G).set({ publishedAt: new Date() }).where(and(inArray(G.attemptId, ids.map((r) => r.id)), isNull(G.publishedAt))).returning({ id: G.attemptId })).length
      : 0;
    revalidatePath(path(courseId, assessmentId));
    revalidatePath("/teach/grading");
    revalidatePath("/teach");
    revalidatePath("/learn", "layout");
    return { ok: true, count: Number(data ?? 0) };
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
    await runAiReview(attemptId);
    revalidatePath(`${path(courseId, assessmentId)}/attempts/${attemptId}`);
    revalidatePath("/teach/grading");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
