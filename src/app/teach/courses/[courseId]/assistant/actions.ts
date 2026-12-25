"use server";

import { revalidatePath } from "next/cache";
import { and, count as countRows, eq } from "drizzle-orm";
import { t, type Db } from "@/db";
import { askCourse, generateCourseTool, NotCoveredError, type AiDifficulty, type AiTool, type DraftContent } from "@/lib/ai-course";
import { visibleInCourse } from "@/lib/resources/visibility";
import { aiModel, isAiConfigured, AiNotConfiguredError, type AiUsage } from "@/lib/ai";
import { aiAllowance, logAiUsage } from "@/lib/ai-usage";
import { canEditAiDraft } from "@/lib/permissions";
import { aiSearchBinding, searchCourse } from "@/lib/resources/search";
import { errorMessage, teacherForCourse, UserError } from "@/lib/teaching/access";
import { courseAiContext } from "./context";
import { isAiGeneration } from "@/lib/ai-mode";
import { bankScope } from "@/lib/bank/scope";
import { offlineTool } from "@/lib/bank/offline";
import { cleanContent } from "./content";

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
};

/** Drafts show on several pages of the course (Quizzes, Slides, Notes, the Ask panel…): refresh them all. */
const revalidateCourse = (courseId: string) => revalidatePath(`/teach/courses/${courseId}`, "layout");

/**
 * Runs one assistant tool on this course's resources and saves the result as
 * a draft only the course's teachers can see.
 */
export async function runAssistant(courseId: string, input: RunInput): Promise<Result<{ draftId: string }>> {
  let lastNotCovered: ((missing: string) => Promise<{ ok: false; error: string; notCovered: NotCovered }>) | null = null;
  try {
    const { user, db } = await teacherForCourse(courseId);
    if (!TOOLS.includes(input.tool)) return { ok: false, error: "Choose a tool." };
    const ai = isAiGeneration();
    if (ai) {
      if (!isAiConfigured()) throw new AiNotConfiguredError();
      const allowance = await aiAllowance(db, user.id);
      if (allowance.left === 0) {
        return { ok: false, error: `You've used your ${allowance.limit} AI requests for the last 24 hours. Please try again later.` };
      }
    }

    const ctx = await courseAiContext(db, courseId);
    let chapterTitle: string | null = null;
    if (input.chapterId) {
      const ch = ctx.chapters.find((c) => c.id === input.chapterId);
      if (!ch) return { ok: false, error: "That chapter isn't part of this course." };
      chapterTitle = ch.title;
    }
    const question = input.question.trim().slice(0, 1000);
    if (input.tool === "ask" && question.length < 3) return { ok: false, error: "Type your question." };
    const topic = (input.topic.trim() || chapterTitle || ctx.courseTitle).slice(0, 200);
    const level = ctx.levels.includes(input.level) ? input.level : (ctx.levels[0] ?? "");
    const difficulty = DIFFICULTIES.includes(input.difficulty) ? input.difficulty : "mixed";
    const count = Math.min(Math.max(Math.round(input.count) || 5, 1), 30);
    const minutes = Math.min(Math.max(Math.round(input.minutes) || 60, 20), 180);
    const paper = input.tool === "test" && input.paperIndex !== null ? (ctx.papers[input.paperIndex] ?? null) : null;

    // Only this course's library and this teacher's own files (and, when chosen, this chapter's) ever reach the prompt.
    const passages = await searchCourse(db, courseId, input.tool === "ask" ? question : topic, {
      owner: user.id,
      limit: input.tool === "ask" ? 8 : 14,
      chapterId: input.chapterId,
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
    if (!ai) {
      const scope = await bankScope(db, user.id, courseId);
      const result = await offlineTool(db, {
        tool: input.tool,
        question,
        topic,
        count,
        minutes,
        passages,
        paper,
        bank: scope.subjectId
          ? { subjectId: scope.subjectId, programmeId: scope.programmeId, boardId: scope.boardId, level: scope.level, paper: paper?.name ?? null, viewerId: user.id }
          : null,
      });
      if (!result) return notCoveredResult("", false);
      const [draft] = await db
        .insert(t.aiDrafts)
        .values({
          courseId,
          chapterId: input.chapterId || null,
          createdBy: user.id,
          tool: input.tool,
          title: result.title.slice(0, 200),
          options: { question, topic, difficulty, count, level, minutes, paper: paper?.name ?? null, offline: true },
          content: result.content,
          sources: result.sources,
        })
        .returning({ id: t.aiDrafts.id });
      revalidateCourse(courseId);
      return { ok: true, draftId: draft.id };
    }

    // Nothing matched: say so without calling the AI (no request used).
    if (passages.length === 0) return notCoveredResult("", false);

    let usage: AiUsage | null = null;
    const onUsage = (u: AiUsage) => (usage = u);
    let result;
    try {
      result =
        input.tool === "ask"
          ? await askCourse({ question, passages, ctx: { courseTitle: ctx.courseTitle, programme: ctx.programme }, level }, onUsage)
          : await generateCourseTool(
              input.tool,
              { passages, ctx: { courseTitle: ctx.courseTitle, programme: ctx.programme }, opts: { topic, difficulty, count, level, minutes, paper } },
              onUsage,
            );
    } finally {
      const u = usage as AiUsage | null;
      // Logged even when it fails (a failed call still counts toward the limit if the API was reached).
      if (u || passages.length) {
        await logAiUsage(db, {
          teacherId: user.id,
          courseId,
          tool: input.tool,
          model: u?.model ?? aiModel(),
          inputTokens: u?.inputTokens ?? 0,
          outputTokens: u?.outputTokens ?? 0,
          ok: u !== null && result !== undefined,
        });
      }
    }

    // An Ask the resources can't answer isn't worth keeping as a draft.
    if (result.content.tool === "ask" && !result.content.covered) return notCoveredResult("");

    const [draft] = await db
      .insert(t.aiDrafts)
      .values({
        courseId,
        chapterId: input.chapterId || null,
        createdBy: user.id,
        tool: input.tool,
        title: result.title.slice(0, 200),
        options: { question, topic, difficulty, count, level, minutes, paper: paper?.name ?? null },
        content: result.content,
        sources: result.sources,
      })
      .returning({ id: t.aiDrafts.id });
    revalidateCourse(courseId);
    return { ok: true, draftId: draft.id };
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
    if (draft.tool !== "quiz" && draft.tool !== "test") return { ok: false, error: "Only quizzes and tests go to the quiz builder." };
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
                prompt: `${q.number ? `${q.number}. ` : ""}${q.prompt}`,
                options,
                // Written questions keep the mark scheme as the "answer" the teacher marks against.
                answer: mcq ? (options[q.correct ?? 0]?.id ?? "a") : q.markScheme || "See mark scheme.",
                explanation: mcq ? q.markScheme || null : null,
                marks: Math.min(Math.max(q.marks, 1), 20),
              };
            })
          : [];
    if (!questions.length) return { ok: false, error: "This draft has no questions." };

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
