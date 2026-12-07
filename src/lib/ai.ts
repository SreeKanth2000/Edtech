import "server-only";
import type { LessonText } from "@/lib/teaching/lesson-text";

/*
 * Every AI call in the app goes through this module. No AI provider is
 * connected yet: each generator below throws AiNotConfiguredError, and every
 * caller turns that into a friendly "AI generation isn't set up yet" message.
 *
 * To turn AI on:
 *   1. Write the provider call inside each function marked "TODO: connect AI API here".
 *   2. Set AI_API_KEY in the environment (Netlify → Site configuration →
 *      Environment variables, and .env.local for local work).
 * The key is read only here, at request time, so builds pass without it.
 *
 * Grounding rule for whoever connects the API: questions, notes and teaching
 * materials must come ONLY from the lesson text passed in (see GROUNDING_RULES
 * and quoteIsInText in src/lib/teaching/lesson-text.ts). If the lessons don't
 * hold enough material, throw AiError with a message saying what's missing
 * rather than filling gaps with outside knowledge.
 */

// ---------- Errors ----------

/** Thrown by every generator until an AI API is connected and AI_API_KEY is set. */
export class AiNotConfiguredError extends Error {
  constructor() {
    super("AI not configured");
    this.name = "AiNotConfiguredError";
  }
}

/** A generation problem the user should see as-is (e.g. "not enough lesson content"). */
export class AiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiError";
  }
}

/** What users see while AI isn't set up. */
export const AI_NOT_SET_UP_MESSAGE = "AI generation isn't set up yet.";

/** The only place the API key is read. Not required at build time. */
function apiKey(): string | null {
  return process.env.AI_API_KEY?.trim() || null;
}

/** True once AI_API_KEY is set. Pages use this to show the "not set up yet" state. */
export function isAiConfigured(): boolean {
  return apiKey() !== null;
}

/** Guard at the top of every generator. */
function requireAi(): string {
  const key = apiKey();
  if (!key) throw new AiNotConfiguredError();
  return key;
}

// ---------- Shared types ----------

export type QuestionType = "mcq" | "true_false" | "short_answer";
export type Difficulty = "easy" | "medium" | "hard";
export type Option = { id: string; label: string };

export type GeneratedQuestion = {
  type: QuestionType;
  difficulty: Difficulty;
  prompt: string;
  /** mcq: ids "a".."d"; true_false: "true"/"false"; short_answer: empty. */
  options: Option[];
  /** The correct option id, or a model answer for short answer. */
  answer: string;
  explanation: string;
  /** The lesson the question was drawn from. */
  source_lesson_id: string;
};

export type LessonSummary = {
  overview: string;
  key_points: string[];
  key_terms: { term: string; definition: string }[];
};

export type LessonPlan = {
  title: string;
  objectives: string[];
  /** Minutes across all segments must add up to the requested time. */
  segments: { minutes: number; activity: string; teacher: string; students: string }[];
  materials: string[];
  check_for_understanding: string;
};

export type Slides = { slides: { title: string; bullets: string[]; speaker_notes: string }[] };

export type Worksheet = {
  title: string;
  instructions: string;
  sections: { heading: string; items: { question: string; answer: string }[] }[];
};

export type Flashcards = { cards: { front: string; back: string }[] };

// ---------- Generators ----------

export type GenerateQuestionsInput = {
  userId: string;
  lessons: LessonText[];
  kind: "quiz" | "test";
  count: number;
  types: QuestionType[];
  /** Percentages that add up to 100. */
  mix: { easy: number; medium: number; hard: number };
};

/** A draft set of questions written only from the given lessons. */
export async function generateQuestions(input: GenerateQuestionsInput): Promise<GeneratedQuestion[]> {
  requireAi();
  // TODO: connect AI API here
  void input;
  throw new AiNotConfiguredError();
}

export type RegenerateQuestionInput = {
  userId: string;
  lessons: LessonText[];
  type: QuestionType;
  difficulty: Difficulty;
  /** The prompt of the question being replaced. */
  replacing: string;
  /** Prompts of the other questions, to avoid duplicates. */
  others: string[];
};

/** One replacement question of the same type and difficulty. */
export async function regenerateQuestion(input: RegenerateQuestionInput): Promise<GeneratedQuestion> {
  requireAi();
  // TODO: connect AI API here
  void input;
  throw new AiNotConfiguredError();
}

export type ExplainAnswerInput = {
  userId: string;
  lessons: LessonText[];
  prompt: string;
  /** The correct answer as text (option label or model answer). */
  answer: string;
};

/** A one- or two-sentence answer-key explanation, from the lessons only. */
export async function explainAnswer(input: ExplainAnswerInput): Promise<string> {
  requireAi();
  // TODO: connect AI API here
  void input;
  throw new AiNotConfiguredError();
}

export type SummarizeNotesInput = { userId: string; lesson: LessonText };

/** Revision notes for one lesson. */
export async function summarizeNotes(input: SummarizeNotesInput): Promise<LessonSummary> {
  requireAi();
  // TODO: connect AI API here
  void input;
  throw new AiNotConfiguredError();
}

export type GenerateLessonPlanInput = {
  userId: string;
  topic: string;
  minutes: number;
  level: string;
  /** Optional source lessons; empty when the teacher gave only a topic. */
  lessons: LessonText[];
};

export async function generateLessonPlan(input: GenerateLessonPlanInput): Promise<LessonPlan> {
  requireAi();
  // TODO: connect AI API here
  void input;
  throw new AiNotConfiguredError();
}

export type MaterialInput = { userId: string; lessons: LessonText[] };

export async function generateSlides(input: MaterialInput): Promise<Slides> {
  requireAi();
  // TODO: connect AI API here
  void input;
  throw new AiNotConfiguredError();
}

export async function generateWorksheet(input: MaterialInput): Promise<Worksheet> {
  requireAi();
  // TODO: connect AI API here
  void input;
  throw new AiNotConfiguredError();
}

export async function generateFlashcards(input: MaterialInput): Promise<Flashcards> {
  requireAi();
  // TODO: connect AI API here
  void input;
  throw new AiNotConfiguredError();
}
