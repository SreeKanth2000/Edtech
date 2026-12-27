"use server";

import { revalidatePath } from "next/cache";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { t, type Db } from "@/db";
import { canPublishToBatches } from "@/lib/permissions";
import { publishAssessmentTo } from "@/lib/data/publish";
import type { PublishInput } from "@/lib/quiz-window";
import { parseChat, TOOL_NAME, type ChatIntent, type ChatScope } from "@/lib/chat/intent";
import { chatSuggestions, type Suggestion } from "@/lib/chat/suggestions";
import { errorMessage, teacherForCourse, UserError } from "@/lib/teaching/access";
import { courseAiContext } from "../assistant/context";
import { runAssistant, saveDraftToQuizBuilder, type RunInput } from "../assistant/actions";
import { chatViews, recentTools, type ChatMessageView } from "./data";

/*
 * The course chat. A message is read with plain rules (lib/chat/intent): a
 * follow-up question when something essential is missing, otherwise the
 * assistant runs exactly as the old generate buttons did (question bank first,
 * the same models, budgets and no-AI fallback). Results are "chat" drafts until
 * the teacher keeps (Save as draft), approves or shares them.
 */

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type Sent = Result<{ messages: ChatMessageView[]; suggestions: Suggestion[] }>;

const M = t.courseChatMessages;

function toRunInput(i: ChatIntent, fresh = false): RunInput {
  return {
    tool: i.tool,
    question: i.question,
    chapterId: i.chapterId,
    lessonId: i.lessonId,
    bookTitle: i.bookTitle,
    topic: i.topic,
    difficulty: i.difficulty,
    count: i.count ?? 1,
    level: "",
    minutes: i.minutes ?? 60,
    paperIndex: null,
    totalMarks: i.totalMarks,
    optionCount: i.optionCount,
    fromChat: true,
    fresh,
  };
}

/** Inserts messages one millisecond apart, so they keep their order. */
async function insertMessages(db: Db, rows: Omit<typeof M.$inferInsert, "createdAt">[]) {
  const now = Date.now();
  return db
    .insert(M)
    .values(rows.map((r, i) => ({ ...r, createdAt: new Date(now + i) })))
    .returning();
}

async function suggestionsFor(db: Db, courseId: string, teacherId: string, ctx: Awaited<ReturnType<typeof courseAiContext>>) {
  const [recent, n] = await Promise.all([recentTools(db, courseId, teacherId), db.$count(M, and(eq(M.courseId, courseId), eq(M.teacherId, teacherId)))]);
  return chatSuggestions(ctx, recent, n);
}

/** Runs one understood request and returns the assistant's message for it. */
async function answer(db: Db, courseId: string, intent: ChatIntent, scopeLabel: string, fresh: boolean): Promise<Omit<typeof M.$inferInsert, "createdAt" | "courseId" | "teacherId">> {
  const data = { intent, scopeLabel };
  const res = await runAssistant(courseId, toRunInput(intent, fresh));
  if (res.ok) return { role: "assistant", kind: "draft", draftId: res.draftId, text: res.notice ?? "", data };
  if (res.notCovered) {
    const where = res.notCovered.chapter ? ` in ${res.notCovered.chapter}` : "";
    return {
      role: "assistant",
      kind: "notice",
      text: `The course resources don't cover this${where}.${res.notCovered.missing ? ` ${res.notCovered.missing}` : ""} Upload material on it under Resources, or try another unit or topic.`,
      data,
    };
  }
  return { role: "assistant", kind: "error", text: res.error, data };
}

/** A teacher's message: a follow-up question back, or the request run and its result card. */
export async function sendChatMessage(courseId: string, text: string, selected: ChatScope | null = null): Promise<Sent> {
  try {
    const { user, db } = await teacherForCourse(courseId);
    const message = text.trim().slice(0, 1000);
    // A follow-up answer can be a single character ("4").
    if (!message) return { ok: false, error: "Type a request or a question." };
    const ctx = await courseAiContext(db, courseId, user.id);

    // A reply to the assistant's follow-up question fills in that request.
    const last = await db
      .select({ role: M.role, kind: M.kind, data: M.data })
      .from(M)
      .where(and(eq(M.courseId, courseId), eq(M.teacherId, user.id)))
      .orderBy(desc(M.createdAt))
      .get();
    const pending = last?.role === "assistant" && last.kind === "follow_up" ? ((last.data as { intent?: ChatIntent }).intent ?? null) : null;
    const scope = selected && (ctx.chapters.some((c) => c.id === selected.chapterId) || ctx.lessons.some((l) => l.id === selected.lessonId)) ? selected : null;
    const parsed = parseChat(message, ctx, { pending, selected: scope });

    const mine = { courseId, teacherId: user.id };
    const reply =
      parsed.kind === "follow_up"
        ? { role: "assistant" as const, kind: "follow_up" as const, text: parsed.question, data: { intent: parsed.intent, scopeLabel: parsed.scopeLabel } }
        : await answer(db, courseId, parsed.intent, parsed.scopeLabel, false);
    const rows = await insertMessages(db, [
      { ...mine, role: "teacher", kind: "text", text: message, data: {} },
      { ...mine, ...reply },
    ]);
    return { ok: true, messages: await chatViews(db, rows), suggestions: await suggestionsFor(db, courseId, user.id, ctx) };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Regenerate: the same request again, written fresh (not from the result cache). */
export async function regenerateChatMessage(courseId: string, messageId: string): Promise<Sent> {
  try {
    const { user, db } = await teacherForCourse(courseId);
    const msg = await db.select().from(M).where(and(eq(M.id, messageId), eq(M.courseId, courseId), eq(M.teacherId, user.id))).get();
    const data = msg?.data as { intent?: ChatIntent; scopeLabel?: string } | undefined;
    if (!msg || msg.role !== "assistant" || !data?.intent) return { ok: false, error: "That result can't be made again." };
    const reply = await answer(db, courseId, data.intent, data.scopeLabel ?? "", true);
    const rows = await insertMessages(db, [
      { courseId, teacherId: user.id, role: "teacher", kind: "text", text: `Regenerate the ${TOOL_NAME[data.intent.tool].toLowerCase()}${data.scopeLabel ? ` for ${data.scopeLabel}` : ""}`, data: {} },
      { courseId, teacherId: user.id, ...reply },
    ]);
    const ctx = await courseAiContext(db, courseId, user.id);
    return { ok: true, messages: await chatViews(db, rows), suggestions: await suggestionsFor(db, courseId, user.id, ctx) };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

async function chatDraft(courseId: string, draftId: string) {
  const ctx = await teacherForCourse(courseId);
  const draft = await ctx.db.select().from(t.aiDrafts).where(and(eq(t.aiDrafts.id, draftId), eq(t.aiDrafts.courseId, courseId))).get();
  if (!draft) throw new UserError("That result no longer exists.");
  return { ...ctx, draft };
}

const SECTION: Record<string, string> = { quiz: "quizzes", test: "quizzes", slides: "slides", flashcards: "flashcards", notes: "notes", lesson_plan: "lesson-plans" };

function revalidate(courseId: string, tool: string) {
  revalidatePath(`/teach/courses/${courseId}`);
  if (SECTION[tool]) revalidatePath(`/teach/courses/${courseId}/${SECTION[tool]}`);
}

/** Save as draft: keeps a chat result in its section (Quizzes, Notes, …). */
export async function keepChatDraft(courseId: string, draftId: string): Promise<Result<{ status: string }>> {
  try {
    const { db, draft } = await chatDraft(courseId, draftId);
    if (draft.tool === "ask") return { ok: false, error: "Answers stay in the chat." };
    if (draft.status === "chat") await db.update(t.aiDrafts).set({ status: "draft" }).where(eq(t.aiDrafts.id, draftId));
    revalidate(courseId, draft.tool);
    return { ok: true, status: draft.status === "chat" ? "draft" : draft.status };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** The quiz-builder copy of a quiz or test result, made once. */
async function ensureAssessment(db: Db, courseId: string, draft: typeof t.aiDrafts.$inferSelect): Promise<string> {
  if (draft.assessmentId) return draft.assessmentId;
  const chapter =
    draft.chapterId ??
    (await db.select({ id: t.chapters.id }).from(t.chapters).where(eq(t.chapters.courseId, courseId)).orderBy(asc(t.chapters.position)).get())?.id;
  if (!chapter) throw new UserError("Add a unit to the course (Content) before saving a quiz.");
  const saved = await saveDraftToQuizBuilder(courseId, draft.id, chapter);
  if (!saved.ok) throw new UserError(saved.error);
  return saved.assessmentId;
}

/** Approve: the teacher has checked it. Quizzes and tests go into the quiz builder (not yet published). */
export async function approveChatDraft(courseId: string, draftId: string): Promise<Result<{ status: string; assessmentId: string | null }>> {
  try {
    const { db, draft } = await chatDraft(courseId, draftId);
    if (draft.tool === "ask") return { ok: false, error: "Answers stay in the chat." };
    const assessmentId = draft.tool === "quiz" || draft.tool === "test" ? await ensureAssessment(db, courseId, draft) : null;
    const status = draft.status === "published" ? "published" : "approved";
    await db.update(t.aiDrafts).set({ status }).where(eq(t.aiDrafts.id, draftId));
    revalidate(courseId, draft.tool);
    return { ok: true, status, assessmentId };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/**
 * Share with batch: students of that batch (or, for null, everyone enrolled) see it. Notes and
 * flashcards are published to it; a quiz or test is saved to the quiz builder and published to it.
 */
/**
 * Shares a result with the batches the teacher picked (never "everyone" without a choice). Quizzes and
 * tests go to the quiz builder and are published there with their open and close times, so students
 * take them in Assignments; notes and flashcards appear on the course page of students in those batches.
 */
export async function shareChatDraft(courseId: string, draftId: string, input: PublishInput): Promise<Result<{ status: string; assessmentId?: string }>> {
  try {
    const { db, draft, actor } = await chatDraft(courseId, draftId);
    if (!["notes", "flashcards", "quiz", "test"].includes(draft.tool)) {
      return { ok: false, error: "Slides and lesson plans stay with teachers. Download slides as PowerPoint to use them in class." };
    }
    const batchIds = [...new Set(input.batchIds ?? [])];
    if (!(await canPublishToBatches(db, actor, { courseId, batchIds }))) {
      return { ok: false, error: batchIds.length ? "Choose batches of this course that you teach." : "Choose at least one batch." };
    }
    let assessmentId: string | undefined;
    // Flashcards posted as a game become a term-matching quiz played in Brain Arena.
    if (draft.tool === "quiz" || draft.tool === "test" || (draft.tool === "flashcards" && input.games?.length)) {
      assessmentId = await ensureAssessment(db, courseId, draft);
      const res = await publishAssessmentTo(db, actor, courseId, assessmentId, { ...input, batchIds });
      if (!res.ok) return res;
      revalidatePath(`/teach/courses/${courseId}/quizzes/${assessmentId}`);
      revalidatePath("/learn/assignments");
    }
    await db.batch([
      db.update(t.aiDrafts).set({ status: "published", batchId: batchIds.length === 1 ? batchIds[0] : null, publishedAt: new Date() }).where(eq(t.aiDrafts.id, draftId)),
      db.delete(t.aiDraftBatches).where(eq(t.aiDraftBatches.draftId, draftId)),
      ...batchIds.map((batchId) => db.insert(t.aiDraftBatches).values({ draftId, batchId })),
    ]);
    revalidate(courseId, draft.tool);
    revalidatePath("/learn", "layout");
    return { ok: true, status: "published", assessmentId };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Clears this teacher's chat on this course (drafts they kept stay in their sections). */
export async function clearChat(courseId: string): Promise<Result> {
  try {
    const { user, db } = await teacherForCourse(courseId);
    const unsaved = await db
      .select({ id: t.aiDrafts.id })
      .from(t.aiDrafts)
      .innerJoin(M, eq(M.draftId, t.aiDrafts.id))
      .where(and(eq(M.courseId, courseId), eq(M.teacherId, user.id), eq(t.aiDrafts.status, "chat")));
    await db.delete(M).where(and(eq(M.courseId, courseId), eq(M.teacherId, user.id)));
    if (unsaved.length) await db.delete(t.aiDrafts).where(inArray(t.aiDrafts.id, unsaved.map((u) => u.id)));
    revalidatePath(`/teach/courses/${courseId}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
