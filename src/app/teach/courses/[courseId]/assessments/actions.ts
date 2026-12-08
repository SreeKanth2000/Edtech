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
import { createAdminClient } from "@/lib/supabase/server";
import { errorMessage, loadLessons, teacherForCourse, UserError } from "@/lib/teaching/access";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const TYPES: QuestionType[] = ["mcq", "true_false", "short_answer"];
const LEVELS: Difficulty[] = ["easy", "medium", "hard"];

type Supabase = Awaited<ReturnType<typeof teacherForCourse>>["supabase"];

/** A batch id is accepted only if it belongs to this course. */
async function checkBatch(supabase: Supabase, courseId: string, batchId: string | null) {
  if (!batchId) return null;
  const { data } = await supabase.from("batches").select("id").eq("id", batchId).eq("course_id", courseId).maybeSingle();
  if (!data) throw new UserError("That batch isn't part of this course.");
  return batchId;
}

/** Only lessons from the chosen section of this course. */
async function lessonsInSection(supabase: Supabase, courseId: string, chapterId: string, lessonIds: string[]) {
  const { data: chapter } = await supabase.from("chapters").select("id").eq("id", chapterId).eq("course_id", courseId).maybeSingle();
  if (!chapter) throw new UserError("Choose a section of this course.");
  if (lessonIds.length === 0) return [];
  const { data } = await supabase.from("lessons").select("id").eq("chapter_id", chapterId).in("id", lessonIds);
  return (data ?? []).map((l) => l.id as string);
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
    const { user, supabase } = await teacherForCourse(input.courseId);
    const types = input.types.filter((t) => TYPES.includes(t));
    const count = Math.min(Math.max(Math.round(input.count), 1), 30);
    if (types.length === 0) return { ok: false, error: "Choose at least one question type." };
    if (input.lessonIds.length === 0) return { ok: false, error: "Choose at least one lesson." };

    const lessonIds = await lessonsInSection(supabase, input.courseId, input.chapterId, input.lessonIds);
    const batchId = await checkBatch(supabase, input.courseId, input.batchId);
    const lessons = await loadLessons(supabase, input.courseId, lessonIds);

    // Generate first, so nothing is saved if generation fails (or AI isn't set up).
    const questions = await generateQuestions({
      userId: user.id,
      lessons,
      kind: input.kind,
      count,
      types,
      mix: input.mix,
    });

    const { data: created, error } = await supabase
      .from("assessments")
      .insert({
        course_id: input.courseId,
        chapter_id: input.chapterId,
        batch_id: batchId,
        kind: input.kind,
        title: input.title.trim() || defaultTitle(input.kind),
        status: "draft",
        lesson_ids: lessonIds,
        settings: { count, types, mix: input.mix },
        created_by: user.id,
      })
      .select("id")
      .single();
    if (error || !created) return { ok: false, error: error?.message ?? "Couldn't save the assessment." };

    const { error: qErr } = await supabase
      .from("assessment_questions")
      .insert(questions.map((q, i) => ({ ...q, assessment_id: created.id, position: i })));
    if (qErr) return { ok: false, error: qErr.message };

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
    const { user, supabase } = await teacherForCourse(input.courseId);
    if (input.kind !== "quiz" && input.kind !== "test") return { ok: false, error: "Choose quiz or test." };
    const lessonIds = await lessonsInSection(supabase, input.courseId, input.chapterId, input.lessonIds);
    const batchId = await checkBatch(supabase, input.courseId, input.batchId);
    const { data: created, error } = await supabase
      .from("assessments")
      .insert({
        course_id: input.courseId,
        chapter_id: input.chapterId,
        batch_id: batchId,
        kind: input.kind,
        title: input.title.trim() || defaultTitle(input.kind),
        status: "draft",
        lesson_ids: lessonIds,
        settings: { manual: true },
        created_by: user.id,
      })
      .select("id")
      .single();
    if (error || !created) return { ok: false, error: error?.message ?? "Couldn't create the assessment." };
    revalidatePath(`/teach/courses/${input.courseId}/assessments`);
    return { ok: true, id: created.id };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

async function loadAssessment(courseId: string, assessmentId: string) {
  const ctx = await teacherForCourse(courseId);
  const { data: a } = await ctx.supabase
    .from("assessments")
    .select("id, lesson_ids")
    .eq("id", assessmentId)
    .eq("course_id", courseId)
    .single();
  if (!a) throw new UserError("Assessment not found.");
  return { ...ctx, assessment: a as { id: string; lesson_ids: string[] } };
}

const path = (courseId: string, assessmentId: string) => `/teach/courses/${courseId}/assessments/${assessmentId}`;

export async function regenerateQuestion(courseId: string, assessmentId: string, questionId: string): Promise<Result> {
  try {
    const { user, supabase, assessment } = await loadAssessment(courseId, assessmentId);
    const { data: all } = await supabase
      .from("assessment_questions")
      .select("id, type, difficulty, prompt")
      .eq("assessment_id", assessmentId);
    const target = (all ?? []).find((q) => q.id === questionId);
    if (!target) return { ok: false, error: "Question not found." };

    const lessons = await loadLessons(supabase, courseId, assessment.lesson_ids);
    const q = await regenerateOne({
      userId: user.id,
      lessons,
      type: target.type as QuestionType,
      difficulty: target.difficulty as Difficulty,
      replacing: target.prompt as string,
      others: (all ?? []).filter((x) => x.id !== questionId).map((x) => x.prompt as string),
    });
    const { error } = await supabase.from("assessment_questions").update(q).eq("id", questionId);
    if (error) return { ok: false, error: error.message };
    revalidatePath(path(courseId, assessmentId));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function writeExplanation(courseId: string, assessmentId: string, questionId: string): Promise<Result> {
  try {
    const { user, supabase, assessment } = await loadAssessment(courseId, assessmentId);
    const { data: q } = await supabase
      .from("assessment_questions")
      .select("prompt, type, options, answer")
      .eq("id", questionId)
      .eq("assessment_id", assessmentId)
      .single();
    if (!q) return { ok: false, error: "Question not found." };
    const options = (q.options as { id: string; label: string }[]) ?? [];
    const answer = q.type === "short_answer" ? (q.answer as string) : (options.find((o) => o.id === q.answer)?.label ?? q.answer);

    const lessons = await loadLessons(supabase, courseId, assessment.lesson_ids);
    const explanation = await explainAnswer({ userId: user.id, lessons, prompt: q.prompt as string, answer: answer as string });
    const { error } = await supabase.from("assessment_questions").update({ explanation }).eq("id", questionId);
    if (error) return { ok: false, error: error.message };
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
    const { supabase } = await loadAssessment(courseId, assessmentId);
    const invalid = validate(q);
    if (invalid) return { ok: false, error: invalid };
    const { error } = await supabase.from("assessment_questions").update(normalise(q)).eq("id", questionId).eq("assessment_id", assessmentId);
    if (error) return { ok: false, error: error.message };
    revalidatePath(path(courseId, assessmentId));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function addQuestion(courseId: string, assessmentId: string, q: QuestionInput): Promise<Result> {
  try {
    const { supabase } = await loadAssessment(courseId, assessmentId);
    const invalid = validate(q);
    if (invalid) return { ok: false, error: invalid };
    const { count } = await supabase
      .from("assessment_questions")
      .select("id", { count: "exact", head: true })
      .eq("assessment_id", assessmentId);
    const { error } = await supabase
      .from("assessment_questions")
      .insert({ ...normalise(q), assessment_id: assessmentId, position: count ?? 0 });
    if (error) return { ok: false, error: error.message };
    revalidatePath(path(courseId, assessmentId));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteQuestion(courseId: string, assessmentId: string, questionId: string): Promise<Result> {
  try {
    const { supabase } = await loadAssessment(courseId, assessmentId);
    const { error } = await supabase.from("assessment_questions").delete().eq("id", questionId).eq("assessment_id", assessmentId);
    if (error) return { ok: false, error: error.message };
    revalidatePath(path(courseId, assessmentId));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function setAssessmentStatus(courseId: string, assessmentId: string, status: "draft" | "published"): Promise<Result> {
  try {
    const { supabase } = await loadAssessment(courseId, assessmentId);
    if (status === "published") {
      const { count } = await supabase
        .from("assessment_questions")
        .select("id", { count: "exact", head: true })
        .eq("assessment_id", assessmentId);
      if (!count) return { ok: false, error: "Add at least one question before publishing." };
    }
    const { error } = await supabase
      .from("assessments")
      .update({ status, published_at: status === "published" ? new Date().toISOString() : null })
      .eq("id", assessmentId);
    if (error) return { ok: false, error: error.message };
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
    const { supabase } = await loadAssessment(courseId, assessmentId);
    if (!input.title.trim()) return { ok: false, error: "Give the assessment a title." };
    if (input.kind !== "quiz" && input.kind !== "test") return { ok: false, error: "Choose quiz or test." };
    const batchId = await checkBatch(supabase, courseId, input.batchId);
    const { error } = await supabase
      .from("assessments")
      .update({ title: input.title.trim(), kind: input.kind, batch_id: batchId })
      .eq("id", assessmentId)
      .eq("course_id", courseId);
    if (error) return { ok: false, error: error.message };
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
    const { supabase } = await loadAssessment(courseId, assessmentId);
    const { error } = await supabase.from("assessments").delete().eq("id", assessmentId).eq("course_id", courseId);
    if (error) return { ok: false, error: error.message };
    revalidatePath(`/teach/courses/${courseId}/assessments`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/**
 * Saves a teacher's marks and comments for one attempt; with publish, the
 * student can then see their mark, the comments and the answer key. The
 * database function checks again that the teacher teaches this course and
 * that each question's marks are within its maximum.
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
    const { supabase } = await loadAssessment(courseId, assessmentId);
    const { data: attempt } = await supabase
      .from("assessment_attempts")
      .select("id")
      .eq("id", attemptId)
      .eq("assessment_id", assessmentId)
      .maybeSingle();
    if (!attempt) return { ok: false, error: "Attempt not found." };

    const clean: Record<string, { marks: number; comment: string }> = {};
    for (const [qid, m] of Object.entries(marks)) {
      const n = Number(m?.marks);
      if (!Number.isFinite(n) || n < 0) return { ok: false, error: "Marks must be 0 or more." };
      clean[qid] = { marks: Math.round(n * 2) / 2, comment: String(m?.comment ?? "").slice(0, 1000) };
    }

    const { error } = await supabase.rpc("grade_attempt", {
      p_attempt: attemptId,
      p_marks: clean,
      p_comment: comment.slice(0, 2000),
      p_publish: publish === true,
    });
    if (error) {
      return { ok: false, error: /between 0 and/i.test(error.message) ? error.message : "Couldn't save the marks. Please try again." };
    }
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

/** Publishes every marked attempt of this assessment that isn't published yet. */
export async function publishResults(courseId: string, assessmentId: string): Promise<Result<{ count: number }>> {
  try {
    const { supabase } = await loadAssessment(courseId, assessmentId);
    const { data, error } = await supabase.rpc("publish_assessment_results", { p_assessment: assessmentId });
    if (error) return { ok: false, error: "Couldn't publish the results. Please try again." };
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
    const { supabase } = await loadAssessment(courseId, assessmentId);
    const { data: attempt } = await supabase
      .from("assessment_attempts")
      .select("id")
      .eq("id", attemptId)
      .eq("assessment_id", assessmentId)
      .maybeSingle();
    if (!attempt) return { ok: false, error: "Attempt not found." };
    if (again) {
      // Teacher checked above; the review table is written only by the server.
      await createAdminClient()
        .from("attempt_ai_reviews")
        .update({ status: "pending", updated_at: new Date().toISOString() })
        .eq("attempt_id", attemptId)
        .neq("status", "running");
    }
    await runAiReview(attemptId);
    revalidatePath(`${path(courseId, assessmentId)}/attempts/${attemptId}`);
    revalidatePath("/teach/grading");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
