import "server-only";
import type { Db } from "@/db";
import { AiCreditError, type AiUsage } from "@/lib/ai";
import { checkAiGate, checkSchoolAiGate, clearCreditError, recordCreditError } from "@/lib/ai-budget";
import { maxCallCostUsd } from "@/lib/ai-pricing";
import { logAiUsage } from "@/lib/ai-usage";

/*
 * One metered AI request: checks the budgets first (with the request's worst-case
 * cost), makes the call, logs its tokens and dollars, and turns "out of credits"
 * into a plain message (and an admin alert). Used by every AI feature outside the
 * course assistant, which does the same steps itself to build a no-AI fallback.
 */

export type Meter = {
  /** The teacher whose limits apply, or null for requests made for students (school limits only). */
  teacherId: string | null;
  courseId: string | null;
  tool: string;
  model: string;
  /** The request's output limit, for its worst-case cost. */
  maxTokens: number;
  /** A rough prompt size, for its worst-case cost. */
  promptTokens?: number;
};

export type Metered<T> = { ok: true; value: T } | { ok: false; reason: string; message: string };

export async function meteredAi<T>(db: Db, m: Meter, call: (onUsage: (u: AiUsage) => void) => Promise<T>): Promise<Metered<T>> {
  const next = maxCallCostUsd(m.model, m.maxTokens, m.promptTokens);
  const gate = m.teacherId ? await checkAiGate(db, m.teacherId, new Date(), next) : await checkSchoolAiGate(db, new Date(), next);
  if (!gate.ok) return { ok: false, reason: gate.reason, message: gate.short };

  let usage: AiUsage | null = null;
  let ok = false;
  try {
    const value = await call((u) => (usage = u));
    ok = true;
    if (!(usage as AiUsage | null)?.cached) await clearCreditError(db);
    return { ok: true, value };
  } catch (err) {
    if (err instanceof AiCreditError) {
      await recordCreditError(db, err.message);
      return { ok: false, reason: "credits", message: "AI isn't available right now: the AI account is out of credits. An admin has been told." };
    }
    throw err;
  } finally {
    const u = usage as AiUsage | null;
    if (u) {
      await logAiUsage(db, {
        teacherId: m.teacherId,
        courseId: m.courseId,
        tool: m.tool,
        model: u.model,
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
