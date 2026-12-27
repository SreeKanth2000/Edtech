"use server";

import { revalidatePath } from "next/cache";
import { and, count as countRows, eq } from "drizzle-orm";
import { t, type Db } from "@/db";
import { tableText } from "@/components/rich-text";
import { askCourse, generateCourseTool, NotCoveredError, toolMaxTokens, toolModel, type AiDifficulty, type AiTool, type DraftContent, type ToolResult } from "@/lib/ai-course";
import { maxCallCostUsd } from "@/lib/ai-pricing";
import { visibleInCourse } from "@/lib/resources/visibility";
import { isAiConfigured, AiCreditError, type AiUsage } from "@/lib/ai";
import { logAiUsage } from "@/lib/ai-usage";
import { checkAiGate, clearCreditError, CREDITS_MESSAGE, recordCreditError } from "@/lib/ai-budget";
import { canEditAiDraft } from "@/lib/permissions";
import { aiSearchBinding, searchCourse } from "@/lib/resources/search";
import { errorMessage, teacherForCourse, UserError } from "@/lib/teaching/access";
import { courseAiContext } from "./context";
import { isAiGeneration } from "@/lib/ai-mode";
import { bankScope } from "@/lib/bank/scope";
import { offlineTool } from "@/lib/bank/offline";
import { formatExamples } from "@/lib/bank/examples";
import { cleanContent } from "./content";
import { flashcardQuestions } from "@/lib/arena/mission-games";

/** What the "not covered" card shows: what was asked, where it looked, and the AI's note (if it got that far). */
export type NotCovered = { query: string; missing: string; chapter: string | null; searched: { library: number; mine: number }; usedRequest: boolean; ai?: boolean };

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string; notCovered?: NotCovered };

const TOOLS: AiTool[] = ["ask", "quiz", "test", "slides", "flashcards", "notes", "lesson_plan"];
const DIFFICULTIES: AiDifficulty[] = ["easy", "medium", "hard", "mixed"];

export type RunInput = {
  tool: AiTool;
  question: string;
  chapterId: string | null;
  topic: string;
  difficulty: AiDifficulty;
  count: number;
  level: string;
  minutes: number;
  paperIndex: number | null;
  /** Narrow to one textbook the AI can use in this course (library or the teacher's own). */
  bookTitle?: string | null;
  /** Narrow to one lesson of the chosen chapter. */
  lessonId?: string | null;
  /** Tests: the total marks to aim for (else the syllabus paper's). */
  totalMarks?: number | null;
  /** Quizzes: options per question, 2–6 (default 4). */
  optionCount?: number | null;
  /** Made in the course chat: saved as an unsaved "chat" result until the teacher keeps it. */
  fromChat?: boolean;
  /** Regenerate: write a new one instead of returning the cached result. */
  fresh?: boolean;
};

/** Drafts show on several pages of the course (Quizzes, Slides, Notes, the Ask panel…): refresh them all. */
const revalidateCourse = (courseId: string) => revalidatePath(`/teach/courses/${courseId}`, "layout");

/**
 * Runs one assistant tool on this course's resources and saves the result as
 * a draft only the course's teachers can see. Nothing reaches students until
 * the teacher publishes it (notes, flashcards) or saves it to a quiz.
 *
 * With AI on it's a hybrid: quizzes and tests take past-paper questions from the
 * question bank first and ask Claude only for the rest; the other tools have
 * Claude write from the course's files. When AI can't be used (no credits, the
 * month's budget or the teacher's limit used up), it builds without AI and the
 * teacher is told why (`notice`).
 */
export async function runAssistant(courseId: string, input: RunInput): Promise<Result<{ draftId: string; notice?: string }>> {
  let lastNotCovered: ((missing: string) => Promise<{ ok: false; error: string; notCovered: NotCovered }>) | null = null;
  try {
    const { user, db } = await teacherForCourse(courseId);
    if (!TOOLS.includes(input.tool)) return { ok: false, error: "Choose a tool." };
    let ai = isAiGeneration();
    let notice: string | undefined;
    if (ai) {
      // The gate counts this request's worst case: every output token it may use.
      const worstCase = maxCallCostUsd(toolModel(input.tool), toolMaxTokens(input.tool, input.count));
      const gate = isAiConfigured() ? await checkAiGate(db, user.id, new Date(), worstCase) : ({ ok: false, message: "AI isn't set up yet, so this was built from the question bank and your course files, without AI." } as const);
      if (!gate.ok) {
        ai = false;
        notice = gate.message;
      }
    }

    const ctx = await courseAiContext(db, courseId, user.id);
    let chapterTitle: string | null = null;
    if (input.chapterId) {
      const ch = ctx.chapters.find((c) => c.id === input.chapterId);
      if (!ch) return { ok: false, error: "That chapter isn't part of this course." };
      chapterTitle = ch.title;
    }
    const bookTitle = input.bookTitle || null;
    if (bookTitle && !ctx.books.includes(bookTitle)) return { ok: false, error: "Choose a textbook from the list." };
    const lesson = input.lessonId ? ctx.lessons.find((l) => l.id === input.lessonId) : null;
    if (input.lessonId && (!lesson || lesson.chapterId !== input.chapterId)) return { ok: false, error: "Choose a lesson from the chosen chapter." };
    const question = input.question.trim().slice(0, 1000);
    if (input.tool === "ask" && question.length < 3) return { ok: false, error: "Type your question." };
    const topic = (input.topic.trim() || lesson?.title || chapterTitle || ctx.courseTitle).slice(0, 200);
    const level = ctx.levels.includes(input.level) ? input.level : (ctx.levels[0] ?? "");
    const difficulty = DIFFICULTIES.includes(input.difficulty) ? input.difficulty : "mixed";
    const count = Math.min(Math.max(Math.round(input.count) || 5, 1), 30);
    const minutes = Math.min(Math.max(Math.round(input.minutes) || 60, 20), 180);
    // Every quiz has the same format: four options, A–D.
    const optionCount = input.tool === "quiz" ? 4 : null;
    const syllabusPaper = input.tool === "test" && input.paperIndex !== null ? (ctx.papers[input.paperIndex] ?? null) : null;
    const totalMarks = input.tool === "test" && input.totalMarks ? Math.min(Math.max(Math.round(input.totalMarks), 5), 200) : null;
    // A total from the teacher overrides the paper's (or makes a free-form test of that size).
    const paper = totalMarks
      ? { name: syllabusPaper?.name ?? "", format: syllabusPaper?.format ?? "Mixed question types", duration: syllabusPaper?.duration ?? "", marks: totalMarks }
      : syllabusPaper;

    // Only this course's library and this teacher's own files (and, when chosen, this chapter's) ever reach the prompt.
    const passages = await searchCourse(db, courseId, input.tool === "ask" ? question : topic, {
      owner: user.id,
      // Only the few most relevant passages are sent (each cut to a page excerpt).
      limit: input.tool === "ask" ? 5 : 8,
      chapterId: input.chapterId,
      bookTitle,
      lessonId: lesson?.id ?? null,
      instance: aiSearchBinding(),
    });

    const notCoveredResult = async (missing: string, usedRequest = true) => {
      const R = t.courseResources;
      const counts = await db
        .select({ scope: R.scope, n: countRows() })
        .from(R)
        .where(and(eq(R.status, "ready"), visibleInCourse("course_resources", courseId, { id: user.id, admin: false })))
        .groupBy(R.scope);
      return {
        ok: false as const,
        error: "The resources don't cover this.",
        notCovered: {
          query: input.tool === "ask" ? question : topic,
          missing,
          chapter: chapterTitle,
          searched: { library: counts.find((c) => c.scope === "library")?.n ?? 0, mine: counts.find((c) => c.scope === "private")?.n ?? 0 },
          usedRequest,
          ai: isAiGeneration(),
        },
      };
    };
    lastNotCovered = notCoveredResult;
    // Without AI: build from the course's files and the question bank (nothing logged as AI usage).
    const scope = await bankScope(db, user.id, courseId);
    const offline = (tool: AiTool, n = count) =>
      offlineTool(db, {
        tool,
        question,
        topic,
        count: n,
        minutes,
        passages,
        paper,
        optionCount,
        // A chosen textbook means that book's files only, so no past-paper questions.
        bank:
          scope.subjectId && !bookTitle
            ? { subjectId: scope.subjectId, programmeId: scope.programmeId, boardId: scope.boardId, level: scope.level, paper: paper?.name || null, viewerId: user.id }
            : null,
      });
    const save = async (result: ToolResult, extra: Record<string, unknown>) => {
      const [draft] = await db
        .insert(t.aiDrafts)
        .values({
          courseId,
          chapterId: input.chapterId || null,
          createdBy: user.id,
          tool: input.tool,
          title: result.title.slice(0, 200),
          options: { question, topic, difficulty, count, level, minutes, paper: paper?.name || null, totalMarks, optionCount, bookTitle, lessonId: lesson?.id ?? null, ...extra },
          content: result.content,
          sources: result.sources,
          ...(input.fromChat ? { status: "chat" as const } : {}),
        })
        .returning({ id: t.aiDrafts.id });
      revalidateCourse(courseId);
      return draft.id;
    };
    const withoutAi = async (why?: string) => {
      const result = await offline(input.tool);
      if (!result) return notCoveredResult("", false);
      return { ok: true as const, draftId: await save(result, { offline: true, notice: why ?? null }), ...(why ? { notice: why } : {}) };
    };
    if (!ai) return withoutAi(notice);

    // With AI, quizzes and tests are written new from the resources: past papers only set the style
    // (format examples below), they are never pasted in.

    // Nothing matched: say so without calling the AI (no request used).
    if (passages.length === 0) return notCoveredResult("", false);

    // A rewrite of items that failed the checks is a second call: its tokens are added to the first's.
    let usage: AiUsage | null = null;
    const onUsage = (u: AiUsage) => {
      const p = usage as AiUsage | null;
      usage = p
        ? {
            ...u,
            inputTokens: p.inputTokens + u.inputTokens,
            outputTokens: p.outputTokens + u.outputTokens,
            cacheReadTokens: (p.cacheReadTokens ?? 0) + (u.cacheReadTokens ?? 0),
            cacheWriteTokens: (p.cacheWriteTokens ?? 0) + (u.cacheWriteTokens ?? 0),
            cached: Boolean(p.cached && u.cached),
          }
        : u;
    };
    // That second call is checked against the budget and the teacher's limit like the first.
    const mayRetry = async (n: number) => (await checkAiGate(db, user.id, new Date(), maxCallCostUsd(toolModel(input.tool), toolMaxTokens(input.tool, n)))).ok;
    const model = toolModel(input.tool);
    // Tests: real past papers of this board and paper (with mark schemes) set the format.
    const examples = input.tool === "test" ? await formatExamples(db, scope, paper?.name || null, user.id) : undefined;
    let result;
    try {
      result =
        input.tool === "ask"
          ? await askCourse({ question, passages, ctx: { courseTitle: ctx.courseTitle, programme: ctx.programme }, level, fresh: input.fresh }, onUsage)
          : await generateCourseTool(
              input.tool,
              { passages, ctx: { courseTitle: ctx.courseTitle, programme: ctx.programme }, opts: { topic, difficulty, count, level, minutes, paper, totalMarks, optionCount, examples }, fresh: input.fresh, mayRetry },
              onUsage,
            );
    } catch (err) {
      // Out of credits: tell the admins, and give the teacher a draft without AI instead of an error.
      if (err instanceof AiCreditError) {
        await recordCreditError(db, err.message);
        return withoutAi(CREDITS_MESSAGE);
      }
      throw err;
    } finally {
      const u = usage as AiUsage | null;
      // Logged even when it fails (a failed call still counts toward the limit if the API was reached).
      if (u || passages.length) {
        await logAiUsage(db, {
          teacherId: user.id,
          courseId,
          tool: input.tool,
          model: u?.model ?? model,
          inputTokens: u?.inputTokens ?? 0,
          outputTokens: u?.outputTokens ?? 0,
          cacheReadTokens: u?.cacheReadTokens,
          cacheWriteTokens: u?.cacheWriteTokens,
          cached: u?.cached,
          ok: u !== null && result !== undefined,
        });
      }
    }

    if (!(usage as AiUsage | null)?.cached) await clearCreditError(db);
    // An Ask the resources can't answer isn't worth keeping as a draft.
    if (result.content.tool === "ask" && !result.content.covered) return notCoveredResult("");

    return { ok: true, draftId: await save(result, {}) };
  } catch (err) {
    if (err instanceof NotCoveredError && lastNotCovered) return lastNotCovered(err.missing);
    return { ok: false, error: errorMessage(err) };
  }
}

async function draftFor(courseId: string, draftId: string) {
  const ctx = await teacherForCourse(courseId);
  const draft = await ctx.db.select().from(t.aiDrafts).where(and(eq(t.aiDrafts.id, draftId), eq(t.aiDrafts.courseId, courseId))).get();
  if (!draft || !(await canEditAiDraft(ctx.db, ctx.actor, draft))) throw new UserError("Draft not found.");
  return { ...ctx, draft };
}

export async function saveDraft(courseId: string, draftId: string, input: { title: string; content: DraftContent }): Promise<Result> {
  try {
    const { db, draft } = await draftFor(courseId, draftId);
    const title = input.title.trim().slice(0, 200);
    if (!title) return { ok: false, error: "Give the draft a title." };
    const content = cleanContent(draft.tool, input.content, draft.sources.length);
    if (!content) return { ok: false, error: "This draft couldn't be saved. Reload the page and try again." };
    await db.update(t.aiDrafts).set({ title, content }).where(eq(t.aiDrafts.id, draftId));
    revalidateCourse(courseId);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteDraft(courseId: string, draftId: string): Promise<Result> {
  try {
    const { db } = await draftFor(courseId, draftId);
    await db.delete(t.aiDrafts).where(eq(t.aiDrafts.id, draftId));
    revalidateCourse(courseId);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Notes and flashcards only: makes them visible to the course's students (or hides them again). */
export async function setDraftPublished(courseId: string, draftId: string, published: boolean): Promise<Result> {
  try {
    const { db, draft } = await draftFor(courseId, draftId);
    if (draft.tool !== "notes" && draft.tool !== "flashcards") return { ok: false, error: "Only notes and flashcards are published to students." };
    await db
      .update(t.aiDrafts)
      .set({ status: published ? "published" : "draft", publishedAt: published ? new Date() : null })
      .where(eq(t.aiDrafts.id, draftId));
    revalidateCourse(courseId);
    revalidatePath("/learn", "layout");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

const OPTION_IDS = ["a", "b", "c", "d", "e", "f"];

async function chapterOf(db: Db, courseId: string, chapterId: string) {
  const ch = await db.select({ id: t.chapters.id }).from(t.chapters).where(and(eq(t.chapters.id, chapterId), eq(t.chapters.courseId, courseId))).get();
  if (!ch) throw new UserError("Choose a chapter of this course.");
  return ch.id;
}

/** Quiz and test drafts: copies the (edited) questions into a new quiz-builder draft. */
export async function saveDraftToQuizBuilder(courseId: string, draftId: string, chapterId: string): Promise<Result<{ assessmentId: string }>> {
  try {
    const { db, draft, user } = await draftFor(courseId, draftId);
    if (draft.tool !== "quiz" && draft.tool !== "test" && draft.tool !== "flashcards") return { ok: false, error: "Only quizzes and tests go to the quiz builder." };
    const chapter = await chapterOf(db, courseId, chapterId);
    const content = draft.content as DraftContent;
    const questions =
      content.tool === "quiz"
        ? content.questions.map((q) => {
            const options = q.options.slice(0, OPTION_IDS.length).map((label, i) => ({ id: OPTION_IDS[i], label }));
            return {
              type: "mcq" as const,
              difficulty: q.difficulty,
              prompt: q.prompt,
              options,
              answer: options[q.correct]?.id ?? "a",
              explanation: q.explanation || null,
              marks: 1,
            };
          })
        : content.tool === "test"
          ? content.questions.map((q) => {
              const mcq = q.type === "mcq" && q.correct !== null && q.options.length >= 2;
              const options = mcq ? q.options.slice(0, OPTION_IDS.length).map((label, i) => ({ id: OPTION_IDS[i], label })) : [];
              return {
                type: mcq ? ("mcq" as const) : ("short_answer" as const),
                difficulty: "medium" as const,
                prompt: testPartPrompt(q),
                options,
                // Written questions keep the mark scheme as the "answer" the teacher marks against.
                answer: mcq ? (options[q.correct ?? 0]?.id ?? "a") : q.markScheme || "See mark scheme.",
                explanation: mcq ? q.markScheme || null : null,
                marks: Math.min(Math.max(q.marks, 1), 30),
              };
            })
          : content.tool === "flashcards"
            ? // Flashcards posted as a game: one term-matching question per card.
              flashcardQuestions(content.cards).map((q) => {
                const options = q.options.map((label, i) => ({ id: OPTION_IDS[i], label }));
                return { type: "mcq" as const, difficulty: "medium" as const, prompt: q.prompt, options, answer: options[q.correct]?.id ?? "a", explanation: null, marks: 1 };
              })
            : [];
    if (!questions.length) return { ok: false, error: content.tool === "flashcards" ? "A game needs at least four flashcards with different terms." : "This draft has no questions." };

    const assessmentId = crypto.randomUUID();
    await db.batch([
      db.insert(t.assessments).values({
        id: assessmentId,
        courseId,
        chapterId: chapter,
        kind: draft.tool === "test" ? "test" : "quiz",
        title: draft.title,
        status: "draft",
        lessonIds: [],
        settings: { manual: true, fromAiDraft: draft.id },
        createdBy: user.id,
      }),
      ...questions.map((q, position) => db.insert(t.assessmentQuestions).values({ ...q, assessmentId, position })),
      db.update(t.aiDrafts).set({ assessmentId }).where(eq(t.aiDrafts.id, draft.id)),
    ]);
    revalidatePath(`/teach/courses/${courseId}/quizzes`);
    revalidateCourse(courseId);
    return { ok: true, assessmentId };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}


/**
 * One part of a written test as saved in the quiz builder: its label on the first line ("1(a)"),
 * then (first part only) the shared context and data table, then the part's own question.
 */
function testPartPrompt(q: { number: string; prompt: string; context?: string; table?: { columns: string[]; rows: string[][] } | null }) {
  const n = q.number.trim();
  const body = [q.context?.trim() ?? "", tableText(q.table), q.prompt.trim()].filter(Boolean).join("\n\n");
  return /^\d+(?:\([a-z]{1,3}\))?$/.test(n) ? `${n}\n${body}` : body;
}
