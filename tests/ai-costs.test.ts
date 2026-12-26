import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/*
 * AI cost control: Haiku for everything (written tests can be switched to Sonnet),
 * tight output limits, a dollar budget in total and per day checked against each
 * request's worst case, every request logged with its cost, cached results free and
 * not counted, and a plain message (and admin alert) when credits run out.
 */

let db: Db;
let close: () => void;
const emails: { to: string; subject: string }[] = [];

vi.mock("@/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db")>()), getDb: () => db }));
vi.mock("@/lib/email", () => ({ sendEmail: async (m: { to: string; subject: string }) => void emails.push(m) }));

const { AiCreditError, aiModelFor, thinkingFor } = await import("@/lib/ai");
const { aiCostUsd, maxCallCostUsd, formatUsd } = await import("@/lib/ai-pricing");
const { toolMaxTokens, toolModel } = await import("@/lib/ai-course");
const { aiSpend, checkAiGate, checkSchoolAiGate, dayStartIst } = await import("@/lib/ai-budget");
const { logAiUsage } = await import("@/lib/ai-usage");
const { meteredAi } = await import("@/lib/ai-run");
const { aiCacheGet, aiCacheKey, aiCachePut } = await import("@/lib/ai-cache");

async function person(id: string, role: t.Role) {
  await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
  await db.insert(t.profiles).values({ id, role, fullName: id.toUpperCase() });
  if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
}

beforeAll(async () => {
  ({ db, close } = await freshDb());
  await person("tch", "teacher");
  await person("adm", "admin");
  await db.insert(t.courses).values({ id: "c", slug: "c", title: "IB Economics", subject: "Economics", status: "published" });
});
afterAll(() => close());
beforeEach(async () => {
  emails.length = 0;
  await db.delete(t.aiUsage);
  await db.delete(t.aiCache);
  await db.update(t.aiSettings).set({ totalBudgetUsd: 4, dailyBudgetUsd: 0.5, monthlyTokenBudget: 2_000_000, teacherMonthlyRequests: 300, teacherDailyRequests: 10, creditErrorAt: null, alertedAt: null });
});

describe("models and output limits", () => {
  it("uses Haiku for everything, written tests included, unless AI_MODEL_TEST says otherwise", () => {
    for (const tool of ["ask", "quiz", "test", "slides", "flashcards", "notes", "lesson_plan"] as const) expect(toolModel(tool)).toBe("claude-haiku-5-5");
    process.env.AI_MODEL_TEST = "claude-sonnet-5-6";
    expect(toolModel("test")).toBe("claude-sonnet-5-6");
    delete process.env.AI_MODEL_TEST;
    expect(aiModelFor("generate")).toBe("claude-haiku-5-5");
  });

  it("turns thinking off on Haiku only", () => {
    expect(thinkingFor("claude-haiku-5-5")).toEqual({ type: "disabled" });
    expect(thinkingFor("claude-sonnet-5-6")).toBeUndefined();
  });

  it("sizes the output limit to the items asked for, with caps", () => {
    expect(toolMaxTokens("ask", 1, "student")).toBe(500);
    expect(toolMaxTokens("quiz", 10)).toBe(2600);
    expect(toolMaxTokens("test", 30)).toBe(10_000);
    expect(toolMaxTokens("flashcards", 100)).toBe(90 * 30 + 250);
  });
});

describe("prices", () => {
  it("prices Haiku and Sonnet per million tokens, cache reads and writes included", () => {
    expect(aiCostUsd("claude-haiku-5-5", { inputTokens: 1_000_000, outputTokens: 1_000_000 })).toBeCloseTo(0.6, 6);
    expect(aiCostUsd("claude-sonnet-5-6", { inputTokens: 1000, outputTokens: 1000, cacheReadTokens: 1000, cacheWriteTokens: 1000 })).toBeCloseTo(0.0146, 6);
    // A model not on the list is priced as the dearest, never as free.
    expect(aiCostUsd("claude-new-model", { inputTokens: 1_000_000, outputTokens: 0 })).toBe(4);
    expect(maxCallCostUsd("claude-haiku-5-5", 500, 4000)).toBeCloseTo(0.00065, 6);
    expect(formatUsd(0.00123)).toBe("$0.0012");
    expect(formatUsd(3.5)).toBe("$3.50");
  });
});

describe("dollar budgets", () => {
  it("logs each request's cost, and cached answers as free", async () => {
    await logAiUsage(db, { teacherId: "tch", courseId: "c", tool: "quiz", model: "claude-haiku-5-5", inputTokens: 10_000, outputTokens: 2000, ok: true });
    await logAiUsage(db, { teacherId: "tch", courseId: "c", tool: "quiz", model: "claude-haiku-5-5", inputTokens: 0, outputTokens: 0, cached: true, ok: true });
    const rows = await db.select().from(t.aiUsage);
    expect(rows.map((r) => r.costUsd).sort()).toEqual([0, 0.002]);
    expect((await aiSpend(db)).total).toBeCloseTo(0.002, 6);
  });

  it("stops before the total budget would be passed by this request's worst case", async () => {
    await db.update(t.aiSettings).set({ totalBudgetUsd: 1, dailyBudgetUsd: 1 });
    await logAiUsage(db, { teacherId: "tch", courseId: "c", tool: "test", model: "claude-sonnet-5-6", inputTokens: 0, outputTokens: 99_000, ok: true }); // $0.99
    expect((await checkAiGate(db, "tch", new Date(), 0.005)).ok).toBe(true);
    const gate = await checkAiGate(db, "tch", new Date(), 0.02);
    expect(gate).toMatchObject({ ok: false, reason: "total_budget" });
    expect((await checkSchoolAiGate(db, new Date(), 0.02)).ok).toBe(false);
  });

  it("stops at the daily budget, counting only today in India time", async () => {
    const now = new Date("2026-12-26T10:00:00Z");
    await db.insert(t.aiUsage).values([
      { teacherId: "tch", courseId: "c", tool: "quiz", model: "claude-haiku-5-5", inputTokens: 1, outputTokens: 1, costUsd: 0.45, ok: true, createdAt: new Date(dayStartIst(now).getTime() + 60_000) },
      { teacherId: "tch", courseId: "c", tool: "quiz", model: "claude-haiku-5-5", inputTokens: 1, outputTokens: 1, costUsd: 2, ok: true, createdAt: new Date(dayStartIst(now).getTime() - 60_000) },
    ]);
    expect((await checkAiGate(db, "tch", now, 0.01)).ok).toBe(true);
    expect(await checkAiGate(db, "tch", now, 0.06)).toMatchObject({ ok: false, reason: "daily_budget" });
  });

  it("doesn't count cached answers toward a teacher's daily request limit", async () => {
    await db.update(t.aiSettings).set({ teacherDailyRequests: 1 });
    await logAiUsage(db, { teacherId: "tch", courseId: "c", tool: "ask", model: "claude-haiku-5-5", inputTokens: 0, outputTokens: 0, cached: true, ok: true });
    expect((await checkAiGate(db, "tch")).ok).toBe(true);
    await logAiUsage(db, { teacherId: "tch", courseId: "c", tool: "ask", model: "claude-haiku-5-5", inputTokens: 100, outputTokens: 50, ok: true });
    expect(await checkAiGate(db, "tch")).toMatchObject({ ok: false, reason: "teacher_day" });
  });
});

describe("metered requests", () => {
  const meter = { teacherId: "tch", courseId: "c", tool: "explanation", model: "claude-haiku-5-5", maxTokens: 300 };

  it("logs tokens and cost for a request that worked", async () => {
    const r = await meteredAi(db, meter, async (onUsage) => {
      onUsage({ inputTokens: 2000, outputTokens: 100, cacheReadTokens: 600, model: "claude-haiku-5-5" });
      return "Because demand rose.";
    });
    expect(r).toEqual({ ok: true, value: "Because demand rose." });
    const [row] = await db.select().from(t.aiUsage);
    expect(row).toMatchObject({ tool: "explanation", teacherId: "tch", cacheReadTokens: 600, ok: true });
    expect(row.costUsd).toBeCloseTo(0.000256, 6);
  });

  it("never calls Claude when a budget is used up", async () => {
    await db.update(t.aiSettings).set({ dailyBudgetUsd: 0 });
    const call = vi.fn();
    const r = await meteredAi(db, meter, call);
    expect(call).not.toHaveBeenCalled();
    expect(r).toMatchObject({ ok: false, reason: "daily_budget" });
    expect(await db.select().from(t.aiUsage)).toHaveLength(0);
  });

  it("turns 'out of credits' into a message, pauses AI and emails the admins", async () => {
    const r = await meteredAi(db, { ...meter, teacherId: null }, async () => {
      throw new AiCreditError();
    });
    expect(r).toMatchObject({ ok: false, reason: "credits" });
    expect((await db.select().from(t.aiSettings).where(eq(t.aiSettings.id, "default")).get())?.creditErrorAt).toBeTruthy();
    expect(emails.length).toBeGreaterThan(0);
    expect(await checkSchoolAiGate(db)).toMatchObject({ ok: false, reason: "credits" });
  });
});

describe("result cache", () => {
  it("returns a stored result for the same request and nothing for a different one", async () => {
    const key = await aiCacheKey({ model: "claude-haiku-5-5", prompt: "Define inflation" });
    expect(await aiCacheGet(key)).toBeNull();
    await aiCachePut(key, "claude-haiku-5-5", { answer: "A rise in prices" });
    expect(await aiCacheGet(key)).toEqual({ answer: "A rise in prices" });
    expect(await aiCacheGet(await aiCacheKey({ model: "claude-haiku-5-5", prompt: "Define deflation" }))).toBeNull();
  });

  it("forgets results after 30 days", async () => {
    const key = await aiCacheKey({ prompt: "old" });
    await aiCachePut(key, "claude-haiku-5-5", { v: 1 }, new Date(Date.now() - 31 * 24 * 60 * 60 * 1000));
    expect(await aiCacheGet(key)).toBeNull();
  });
});
