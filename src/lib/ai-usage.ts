import "server-only";
import { and, count, eq, gte, gt, or } from "drizzle-orm";
import { t, type Db } from "@/db";
import { aiCostUsd } from "@/lib/ai-pricing";

/*
 * AI usage: every AI request is logged (teacher, course, tool, tokens, dollars),
 * which drives the budgets, the per-teacher limits and the admin's usage view.
 */

/** Requests a teacher may make in any 24 hours (AI_DAILY_LIMIT_PER_TEACHER, default 10). */
export function aiDailyLimit(): number {
  const n = Number(process.env.AI_DAILY_LIMIT_PER_TEACHER);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 10;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How many requests this teacher made in the last 24 hours, and how many are
 * left. Failed requests that used no tokens (AI down, out of credits) don't count.
 */
export async function aiAllowance(db: Db, teacherId: string, now = new Date()) {
  const [row] = await db
    .select({ n: count() })
    .from(t.aiUsage)
    .where(
      and(
        eq(t.aiUsage.teacherId, teacherId),
        gte(t.aiUsage.createdAt, new Date(now.getTime() - DAY_MS)),
        eq(t.aiUsage.cached, false),
        or(eq(t.aiUsage.ok, true), gt(t.aiUsage.inputTokens, 0)),
      ),
    );
  const used = row?.n ?? 0;
  const limit = aiDailyLimit();
  return { used, limit, left: Math.max(0, limit - used) };
}

export async function logAiUsage(
  db: Db,
  /** teacherId is null for requests made for students (AI answers to doubts), which don't count toward a teacher's limit. */
  row: {
    teacherId: string | null;
    courseId: string | null;
    tool: string;
    model: string | null;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    /** Answered from the result cache: nothing was paid. */
    cached?: boolean;
    ok: boolean;
  },
) {
  const costUsd = row.cached ? 0 : aiCostUsd(row.model, row);
  await db.insert(t.aiUsage).values({ ...row, cacheReadTokens: row.cacheReadTokens ?? 0, cacheWriteTokens: row.cacheWriteTokens ?? 0, cached: row.cached ?? false, costUsd });
}
