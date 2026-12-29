import "server-only";
import { and, eq } from "drizzle-orm";
import { t, type Db } from "@/db";
import { AiCreditError, aiModelFor, isAiConfigured, type AiUsage } from "@/lib/ai";
import { askCourse, toolMaxTokens } from "@/lib/ai-course";
import { maxCallCostUsd } from "@/lib/ai-pricing";
import { checkSchoolAiGate, clearCreditError, recordCreditError } from "@/lib/ai-budget";
import { isAiGeneration } from "@/lib/ai-mode";
import { logAiUsage } from "@/lib/ai-usage";
import { getCatalogue } from "@/lib/programmes";
import { aiSearchBinding, searchCourse } from "@/lib/resources/search";
import { sourcesForViewer } from "@/lib/resources/source-view";

/*
 * AI answers to students' doubts. When a student posts a doubt, the AI answers
 * it from the admin Library resources of that student's course only (never a
 * teacher's own files, never another course). The answer shows beside the
 * question as "AI answer"; the student's teacher approves, corrects or replies.
 *
 * The AI doesn't guess: if the resources don't cover the question, or AI can't
 * be used (off, out of credits, a budget used up), the doubt simply
 * waits for the teacher (ai_state not_covered / unavailable).
 *
 * Cost: one short answer (Haiku, at most 500 output tokens, the 4 most relevant
 * passages) per doubt, once. Follow-ups go to the teacher, not the AI.
 */

/** Whether a new doubt should be sent to the AI at all. */
export const doubtAiEnabled = () => isAiGeneration() && isAiConfigured();

/**
 * Answers one doubt. Runs once: it claims the doubt (pending → working) so a
 * queue redelivery doesn't answer twice. Returns the state it ended in.
 */
export async function answerDoubt(db: Db, doubtId: string, opts: { fresh?: boolean } = {}): Promise<string | null> {
  const D = t.doubts;
  const claimed = await db
    .update(D)
    .set({ aiState: "working", aiAt: new Date() })
    .where(and(eq(D.id, doubtId), eq(D.aiState, "pending")))
    .returning({ id: D.id, courseId: D.courseId, question: D.question, lessonId: D.lessonId })
    .get();
  if (!claimed) return null;
  // One line per doubt in Workers Logs: what was searched, what was found, and why it ended as it did.
  const trace: Trace = { doubtId, courseId: claimed.courseId, lessonId: claimed.lessonId, passages: null, reason: null };
  const finish = async (state: "answered" | "not_covered" | "unavailable", answer: string | null = null, sources: ReturnType<typeof sourcesForViewer> | null = null) => {
    await db.update(D).set({ aiState: state, aiAnswer: answer, aiSources: sources, aiAt: new Date() }).where(eq(D.id, doubtId));
    console.log(JSON.stringify({ event: "doubt.ai", ...trace, state }));
    return state;
  };

  try {
    return await answerClaimed(db, claimed, finish, trace, opts.fresh === true);
  } catch (err) {
    console.error("AI answer to doubt failed", err);
    trace.reason = `error: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300);
    return finish("unavailable");
  }
}

type Trace = { doubtId: string; courseId: string; lessonId: string | null; passages: number | null; reason: string | null };
type Claimed = { id: string; courseId: string; question: string; lessonId: string | null };
type Finish = (state: "answered" | "not_covered" | "unavailable", answer?: string | null, sources?: ReturnType<typeof sourcesForViewer> | null) => Promise<string>;

async function answerClaimed(db: Db, claimed: Claimed, finish: Finish, trace: Trace, fresh: boolean): Promise<string> {
  const stop = (reason: string, state: "not_covered" | "unavailable" = "unavailable") => {
    trace.reason = reason;
    return finish(state);
  };
  if (!doubtAiEnabled()) return stop("AI generation is off or not set up");
  const gate = await checkSchoolAiGate(db, new Date(), maxCallCostUsd(aiModelFor("ask"), toolMaxTokens("ask", 1, "student")));
  if (!gate.ok) return stop(`AI budget gate: ${gate.reason}`);

  const course = await db.select({ title: t.courses.title, offeringId: t.courses.offeringId }).from(t.courses).where(eq(t.courses.id, claimed.courseId)).get();
  if (!course) return stop("course not found");
  const lesson = claimed.lessonId
    ? await db.select({ chapterId: t.lessons.chapterId }).from(t.lessons).where(eq(t.lessons.id, claimed.lessonId)).get()
    : null;

  // Library files only (no owner): the student's course and library books tagged for it.
  let passages = await searchCourse(db, claimed.courseId, claimed.question, { owner: null, limit: 4, chapterId: lesson?.chapterId ?? null, instance: aiSearchBinding() });
  if (passages.length === 0 && lesson?.chapterId) {
    passages = await searchCourse(db, claimed.courseId, claimed.question, { owner: null, limit: 4, instance: aiSearchBinding() });
  }
  trace.passages = passages.length;
  if (passages.length === 0) return stop("no matching passages in the course's Library files", "not_covered");

  const catalogue = await getCatalogue();
  const offering = course.offeringId ? catalogue.offerings.find((o) => o.id === course.offeringId) : undefined;
  const programme = offering ? catalogue.programmes.find((p) => p.id === offering.programmeId)?.name ?? null : null;

  let usage: AiUsage | null = null;
  let ok = false;
  try {
    const result = await askCourse(
      { question: claimed.question, passages, ctx: { courseTitle: course.title, programme }, level: "", audience: "student", fresh },
      (u) => (usage = u),
    );
    ok = true;
    if (!(usage as AiUsage | null)?.cached) await clearCreditError(db);
    if (result.content.tool !== "ask" || !result.content.covered) return stop("the AI said the passages don't cover it", "not_covered");
    const text = result.content.answer.map((a) => a.text.trim()).filter(Boolean).join("\n\n");
    if (!text) return stop("the AI returned an empty answer", "not_covered");
    // Students and teachers see each source's title, chapter and page, never the file or its text.
    return finish("answered", text.slice(0, 8000), sourcesForViewer(result.sources));
  } catch (err) {
    if (err instanceof AiCreditError) {
      await recordCreditError(db, err.message);
      return stop("out of AI credits");
    }
    throw err;
  } finally {
    const u = usage as AiUsage | null;
    if (u) {
      await logAiUsage(db, {
        teacherId: null,
        courseId: claimed.courseId,
        tool: "doubt",
        model: u.model ?? aiModelFor("ask"),
        inputTokens: u.inputTokens,
        outputTokens: u.outputTokens,
        cacheReadTokens: u.cacheReadTokens,
        cacheWriteTokens: u.cacheWriteTokens,
        cached: u.cached,
        ok,
      });
    }
  }
}
