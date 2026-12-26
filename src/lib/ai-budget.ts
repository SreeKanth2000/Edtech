import "server-only";
import { and, count, eq, gt, gte, or, sql, sum } from "drizzle-orm";
import { formatUsd } from "@/lib/ai-pricing";
import { t, type Db } from "@/db";
import { emailAdmins } from "@/lib/data/batches";

/*
 * The AI budget. Before every Claude request the app checks, in order:
 *   1. Claude hasn't just refused for lack of credits (checked again after 30 minutes);
 *   2. the school's total dollar budget (the credits bought, less a buffer) won't be passed;
 *   3. today's dollar budget (India time) won't be passed;
 *   4. this month's token budget for the whole school isn't used up;
 *   5. the teacher is within their monthly and daily request limits.
 * Each check counts the request's worst case (its prompt plus every output token
 * it may use), so the budget can't be overshot by the request that crosses it.
 * When any of these fails, the assistant builds from the question bank and the course's
 * files without AI, and tells the teacher why. A credit error also emails the admins.
 */

export type AiSettings = typeof t.aiSettings.$inferSelect;

export const DEFAULT_AI_SETTINGS: Omit<AiSettings, "updatedAt"> = {
  id: "default",
  monthlyTokenBudget: 2_000_000,
  teacherMonthlyRequests: 300,
  teacherDailyRequests: 10,
  totalBudgetUsd: 4,
  dailyBudgetUsd: 0.5,
  creditErrorAt: null,
  creditErrorMessage: null,
  alertedAt: null,
  updatedBy: null,
};

const DAY_MS = 24 * 60 * 60 * 1000;
const CREDIT_RECHECK_MS = 30 * 60 * 1000;
const ALERT_EVERY_MS = 6 * 60 * 60 * 1000;
const IST_MS = 330 * 60 * 1000;

/** The start of today in India time, as an instant. */
export function dayStartIst(now = new Date()): Date {
  const ist = new Date(now.getTime() + IST_MS);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - IST_MS);
}

/** The start of the calendar month in India time, as an instant. */
export function monthStartIst(now = new Date()): Date {
  const ist = new Date(now.getTime() + IST_MS);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - IST_MS);
}

export async function getAiSettings(db: Db): Promise<AiSettings> {
  const row = await db.select().from(t.aiSettings).where(eq(t.aiSettings.id, "default")).get();
  return row ?? { ...DEFAULT_AI_SETTINGS, updatedAt: new Date(0) };
}

/** Requests that reached Claude count; ones that failed before using any tokens, or were answered from the cache, don't. */
const counted = and(eq(t.aiUsage.cached, false), or(eq(t.aiUsage.ok, true), gt(t.aiUsage.inputTokens, 0)));

/** Dollars spent on AI: ever, and today (India time). */
export async function aiSpend(db: Db, now = new Date()) {
  const [all, today] = await Promise.all([
    db.select({ usd: sql<number>`coalesce(${sum(t.aiUsage.costUsd)}, 0)` }).from(t.aiUsage).get(),
    db.select({ usd: sql<number>`coalesce(${sum(t.aiUsage.costUsd)}, 0)` }).from(t.aiUsage).where(gte(t.aiUsage.createdAt, dayStartIst(now))).get(),
  ]);
  return { total: Number(all?.usd ?? 0), today: Number(today?.usd ?? 0) };
}

/** Tokens used this month by everyone, and requests by one teacher this month and in the last 24 hours. */
export async function aiUsageNow(db: Db, teacherId: string, now = new Date()) {
  const from = monthStartIst(now);
  const [month, teacher, day] = await Promise.all([
    db
      .select({ tokens: sql<number>`coalesce(${sum(t.aiUsage.inputTokens)}, 0) + coalesce(${sum(t.aiUsage.outputTokens)}, 0)` })
      .from(t.aiUsage)
      .where(gte(t.aiUsage.createdAt, from))
      .get(),
    db.select({ n: count() }).from(t.aiUsage).where(and(eq(t.aiUsage.teacherId, teacherId), gte(t.aiUsage.createdAt, from), counted)).get(),
    db
      .select({ n: count() })
      .from(t.aiUsage)
      .where(and(eq(t.aiUsage.teacherId, teacherId), gte(t.aiUsage.createdAt, new Date(now.getTime() - DAY_MS)), counted))
      .get(),
  ]);
  return { monthTokens: Number(month?.tokens ?? 0), teacherMonth: teacher?.n ?? 0, teacherDay: day?.n ?? 0 };
}

/** A teacher's monthly request limit: their own, or the default. */
export async function teacherMonthlyLimit(db: Db, teacherId: string, settings?: AiSettings): Promise<number> {
  const own = await db.select({ n: t.aiTeacherLimits.monthlyRequests }).from(t.aiTeacherLimits).where(eq(t.aiTeacherLimits.teacherId, teacherId)).get();
  return own?.n ?? (settings ?? (await getAiSettings(db))).teacherMonthlyRequests;
}

export type GateReason = "credits" | "total_budget" | "daily_budget" | "budget" | "teacher_month" | "teacher_day";
/** `message` explains the fallback to a teacher using the assistant; `short` says only why AI wasn't used. */
export type AiGate = { ok: true } | { ok: false; reason: GateReason; message: string; short: string };

const WITHOUT_AI = "so this was built from the question bank and your course files, without AI.";

/** The school-wide dollar and credit checks shared by every request. */
async function schoolChecks(db: Db, settings: AiSettings, now: Date, nextCostUsd: number): Promise<Exclude<AiGate, { ok: true }> | null> {
  if (settings.creditErrorAt && now.getTime() - settings.creditErrorAt.getTime() < CREDIT_RECHECK_MS) {
    return { ok: false, reason: "credits", message: CREDITS_MESSAGE, short: "AI isn't available right now: the AI account is out of credits. An admin has been told." };
  }
  const spend = await aiSpend(db, now);
  if (spend.total + nextCostUsd > settings.totalBudgetUsd) {
    return {
      ok: false,
      reason: "total_budget",
      message: `The school's AI budget (${formatUsd(settings.totalBudgetUsd)}) is used up, ${WITHOUT_AI} An admin can raise it in AI usage.`,
      short: `The school's AI budget (${formatUsd(settings.totalBudgetUsd)}) is used up. An admin can raise it in AI usage.`,
    };
  }
  if (spend.today + nextCostUsd > settings.dailyBudgetUsd) {
    return {
      ok: false,
      reason: "daily_budget",
      message: `Today's AI budget (${formatUsd(settings.dailyBudgetUsd)}) is used up, ${WITHOUT_AI} AI is available again after midnight (India time).`,
      short: `Today's AI budget (${formatUsd(settings.dailyBudgetUsd)}) is used up. AI is available again after midnight (India time).`,
    };
  }
  return null;
}

/**
 * Whether this teacher's next request may go to Claude, and if not, what to tell them.
 * `nextCostUsd` is the most the request can cost (see maxCallCostUsd).
 */
export async function checkAiGate(db: Db, teacherId: string, now = new Date(), nextCostUsd = 0.01): Promise<AiGate> {
  const settings = await getAiSettings(db);
  const school = await schoolChecks(db, settings, now, nextCostUsd);
  if (school) return school;
  const [use, limit] = await Promise.all([aiUsageNow(db, teacherId, now), teacherMonthlyLimit(db, teacherId, settings)]);
  if (use.monthTokens >= settings.monthlyTokenBudget) {
    return {
      ok: false,
      reason: "budget",
      message: `This month's AI token budget for the school is used up, ${WITHOUT_AI} An admin can raise the budget.`,
      short: "This month's AI token budget for the school is used up. An admin can raise it in AI usage.",
    };
  }
  if (use.teacherMonth >= limit) {
    return { ok: false, reason: "teacher_month", message: `You've used your ${limit} AI requests for this month, ${WITHOUT_AI}`, short: `You've used your ${limit} AI requests for this month.` };
  }
  if (use.teacherDay >= settings.teacherDailyRequests) {
    return {
      ok: false,
      reason: "teacher_day",
      message: `You've used your ${settings.teacherDailyRequests} AI requests for the last 24 hours, ${WITHOUT_AI}`,
      short: `You've used your ${settings.teacherDailyRequests} AI requests for the last 24 hours. Try again tomorrow.`,
    };
  }
  return { ok: true };
}

/**
 * For requests made for students (AI answers to doubts, AI marking): only the
 * school-wide checks (credits, the dollar budgets, the monthly token budget).
 * No teacher's limit is used.
 */
export async function checkSchoolAiGate(db: Db, now = new Date(), nextCostUsd = 0.01): Promise<AiGate> {
  const settings = await getAiSettings(db);
  const school = await schoolChecks(db, settings, now, nextCostUsd);
  if (school) return school;
  const month = await db
    .select({ tokens: sql<number>`coalesce(${sum(t.aiUsage.inputTokens)}, 0) + coalesce(${sum(t.aiUsage.outputTokens)}, 0)` })
    .from(t.aiUsage)
    .where(gte(t.aiUsage.createdAt, monthStartIst(now)))
    .get();
  if (Number(month?.tokens ?? 0) >= settings.monthlyTokenBudget) {
    return { ok: false, reason: "budget", message: "This month's AI token budget for the school is used up.", short: "This month's AI token budget for the school is used up. An admin can raise it in AI usage." };
  }
  return { ok: true };
}

export const CREDITS_MESSAGE =
  "AI isn't available right now (the AI account is out of credits), so this was built from the question bank and your course files, without AI. An admin has been told.";

/** Records that Claude refused for lack of credits, and emails the admins (at most every 6 hours). */
export async function recordCreditError(db: Db, message: string, now = new Date()) {
  const settings = await getAiSettings(db);
  const alert = !settings.alertedAt || now.getTime() - settings.alertedAt.getTime() >= ALERT_EVERY_MS;
  await db
    .insert(t.aiSettings)
    .values({ id: "default", creditErrorAt: now, creditErrorMessage: message.slice(0, 500), ...(alert ? { alertedAt: now } : {}) })
    .onConflictDoUpdate({
      target: t.aiSettings.id,
      set: { creditErrorAt: now, creditErrorMessage: message.slice(0, 500), ...(alert ? { alertedAt: now } : {}) },
    });
  if (alert) {
    await emailAdmins(
      db,
      `ai-credits:${now.toISOString().slice(0, 13)}`,
      "AI is out of credits",
      `Claude refused an AI request because the account is out of credits:\n\n${message}\n\nTeachers are getting question-bank and file-based drafts without AI until credits are added. Add credits in the Claude Console under Plans & Billing; the site tries AI again within 30 minutes.`,
    );
  }
}

/** A request worked: AI has credits again. */
export async function clearCreditError(db: Db) {
  await db.update(t.aiSettings).set({ creditErrorAt: null, creditErrorMessage: null }).where(and(eq(t.aiSettings.id, "default"), sql`${t.aiSettings.creditErrorAt} is not null`));
}
