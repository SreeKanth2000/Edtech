"use server";

import { revalidatePath } from "next/cache";
import {
  explainAnswer,
  generateAssessmentQuestions,
  regenerateQuestion as regenerateOne,
  type Difficulty,
  type QuestionType,
} from "@/lib/ai/generators";
import { errorMessage, loadLessons, teacherForCourse } from "@/lib/ai/teacher-access";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const TYPES: QuestionType[] = ["mcq", "true_false", "short_answer"];
const LEVELS: Difficulty[] = ["easy", "medium", "hard"];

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
}): Promise<Result<{ id: string; dropped: number; saved: number }>> {
  try {
    const { user, supabase } = await teacherForCourse(input.courseId);
    const types = input.types.filter((t) => TYPES.includes(t));
    const count = Math.min(Math.max(Math.round(input.count), 1), 30);
    if (types.length === 0) return { ok: false, error: "Choose at least one question type." };
    if (input.lessonIds.length === 0) return { ok: false, error: "Choose at least one lesson." };

    // Only lessons from the chosen section.
    const { data: inSection } = await supabase
      .from("lessons")
      .select("id")
      .eq("chapter_id", input.chapterId)
      .in("id", input.lessonIds);
    const lessonIds = (inSection ?? []).map((l) => l.id as string);
    const lessons = await loadLessons(supabase, input.courseId, lessonIds);

    const { questions, dropped } = await generateAssessmentQuestions({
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
        batch_id: input.batchId,
        kind: input.kind,
        title: input.title.trim() || (input.kind === "test" ? "Section test" : "Practice quiz"),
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
    return { ok: true, id: created.id, dropped, saved: questions.length };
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
  if (!a) throw new Error("Assessment not found");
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
