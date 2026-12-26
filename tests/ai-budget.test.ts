import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/*
 * AI on, as a hybrid with a budget: quizzes take past-paper questions from the bank first and
 * ask Claude only for the rest; the school's monthly budget and each teacher's limits are checked
 * before every request; and when Claude has no credits, the teacher still gets a draft (built
 * without AI, with a clear notice) and the admins are emailed once.
 */

let db: Db;
let close: () => void;
const current = { id: "tch", role: "teacher" as t.Role };
const emails: { to: string; subject: string }[] = [];
const generateCourseTool = vi.fn();

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => current, requireRole: async () => current }));
vi.mock("@/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db")>()), getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/email", () => ({ sendEmail: async (m: { to: string; subject: string }) => void emails.push(m) }));
vi.mock("@/lib/ai", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/ai")>()), isAiConfigured: () => true }));
vi.mock("@/lib/ai-course", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/ai-course")>()), generateCourseTool: (...a: unknown[]) => generateCourseTool(...a) }));

process.env.AI_GENERATION = "true";
const { AiCreditError } = await import("@/lib/ai");
const { checkAiGate, monthStartIst } = await import("@/lib/ai-budget");
const { mergeQuestions } = await import("@/lib/ai-hybrid");
const { runAssistant } = await import("@/app/teach/courses/[courseId]/assistant/actions");

const NOTES = `Inflation
Inflation is a sustained rise in the general price level over time. It reduces the purchasing power of money.
Demand-pull inflation is caused by aggregate demand growing faster than supply.`;

async function person(id: string, role: t.Role) {
  await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
  await db.insert(t.profiles).values({ id, role, fullName: id.toUpperCase() });
  if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
}

const quiz = (n: number) => ({
  title: "Quiz: inflation",
  sources: [{ resourceId: "notes", title: "Inflation notes", page: 1, pageLabel: "page 1", quote: "Inflation is a sustained rise", scope: "library" }],
  content: {
    tool: "quiz",
    questions: Array.from({ length: n }, (_, i) => ({ prompt: `AI question ${i + 1}`, options: ["a", "b", "c", "d"], correct: 1, explanation: "Because.", difficulty: "medium", sources: [0] })),
  },
});
const run = (tool: "quiz" | "notes", count: number) =>
  runAssistant("c", { tool, question: "", chapterId: null, topic: "inflation", difficulty: "mixed", count, level: "", minutes: 60, paperIndex: null });
const draftOf = (id: string) => db.select().from(t.aiDrafts).where(eq(t.aiDrafts.id, id)).get();

beforeAll(async () => {
  ({ db, close } = await freshDb());
  await person("tch", "teacher");
  await person("adm", "admin");
  await db.insert(t.courses).values({ id: "c", slug: "c", title: "IGCSE Economics", subject: "Economics", status: "published", offeringId: "igcse-economics-cie" });
  await db.insert(t.courseTeachers).values({ courseId: "c", teacherId: "tch" });
  await db.insert(t.courseResources).values({
    id: "notes", courseId: "c", title: "Inflation notes", kind: "pdf", fileName: "notes.pdf", contentType: "application/pdf", sizeBytes: 1, storageKey: "k/notes", status: "ready",
    programmeId: "igcse", boardId: "cie", subjectId: "economics",
  });
  await db.insert(t.courseResourcePages).values({ resourceId: "notes", courseId: "c", page: 1, text: NOTES });
  await db.insert(t.courseResources).values({
    id: "qp", courseId: "c", title: "0455 June 2023 Paper 1", kind: "pdf", fileName: "0455_s23_qp_12.pdf", contentType: "application/pdf", sizeBytes: 1, storageKey: "k/qp", status: "ready",
    programmeId: "igcse", boardId: "cie", subjectId: "economics", paperKind: "mcq_paper",
  });
  for (let i = 1; i <= 6; i++) {
    await db.insert(t.paperQuestions).values({
      resourceId: "qp", programmeId: "igcse", boardId: "cie", subjectId: "economics", number: String(i), position: i, topic: "Inflation and deflation",
      marks: 1, type: "mcq", prompt: `Which describes inflation ${i}?`, options: ["A rise in the price level", "A fall in output", "A rise in exports", "A fall in taxes"],
      correct: 0, answerStatus: "official", explanation: "Inflation is a rise in the general price level.", page: 1,
    });
  }
});
afterAll(() => close());
beforeEach(async () => {
  generateCourseTool.mockReset();
  emails.length = 0;
  await db.delete(t.aiUsage);
  await db.delete(t.aiTeacherLimits);
  await db.update(t.aiSettings).set({ monthlyTokenBudget: 2_000_000, teacherMonthlyRequests: 300, teacherDailyRequests: 40, creditErrorAt: null, creditErrorMessage: null, alertedAt: null });
});

describe("the AI budget", () => {
  const use = (tokens: number, when = new Date()) =>
    db.insert(t.aiUsage).values({ teacherId: "tch", courseId: "c", tool: "quiz", model: "m", inputTokens: tokens, outputTokens: 0, ok: true, createdAt: when });

  it("lets a request through within the budget and the teacher's limits", async () => {
    expect(await checkAiGate(db, "tch")).toEqual({ ok: true });
  });

  it("stops at the school's monthly token budget, counting only this month", async () => {
    await db.update(t.aiSettings).set({ monthlyTokenBudget: 1000 });
    await use(5000, new Date(monthStartIst().getTime() - 1000)); // last month
    expect((await checkAiGate(db, "tch")).ok).toBe(true);
    await use(1000);
    expect(await checkAiGate(db, "tch")).toMatchObject({ ok: false, reason: "budget" });
  });

  it("uses a teacher's own monthly limit over the default, then the 24-hour limit", async () => {
    await db.insert(t.aiTeacherLimits).values({ teacherId: "tch", monthlyRequests: 2 });
    await use(10);
    expect((await checkAiGate(db, "tch")).ok).toBe(true);
    await use(10);
    expect(await checkAiGate(db, "tch")).toMatchObject({ ok: false, reason: "teacher_month" });
    await db.delete(t.aiTeacherLimits);
    await db.update(t.aiSettings).set({ teacherDailyRequests: 2 });
    expect(await checkAiGate(db, "tch")).toMatchObject({ ok: false, reason: "teacher_day" });
  });

  it("pauses AI for 30 minutes after a credit error, then tries again", async () => {
    await db.update(t.aiSettings).set({ creditErrorAt: new Date(Date.now() - 5 * 60_000) });
    expect(await checkAiGate(db, "tch")).toMatchObject({ ok: false, reason: "credits" });
    await db.update(t.aiSettings).set({ creditErrorAt: new Date(Date.now() - 31 * 60_000) });
    expect((await checkAiGate(db, "tch")).ok).toBe(true);
  });
});

describe("hybrid quizzes", () => {
  it("uses only the question bank when it has enough questions (no AI request)", async () => {
    const r = await run("quiz", 4);
    expect(r).toMatchObject({ ok: true, notice: expect.stringContaining("All 4 questions came from the question bank") });
    expect(generateCourseTool).not.toHaveBeenCalled();
    const d = await draftOf((r as { draftId: string }).draftId);
    expect(d?.status).toBe("draft");
    expect((d?.content as { questions: unknown[] }).questions).toHaveLength(4);
  });

  it("asks Claude only for the questions the bank can't supply, and keeps every source right", async () => {
    generateCourseTool.mockImplementation(async (_tool, input: { opts: { count: number; avoid?: string[] } }) => quiz(input.opts.count));
    const r = await run("quiz", 8);
    expect(r.ok).toBe(true);
    const [, input] = generateCourseTool.mock.calls[0] as [string, { opts: { count: number; avoid: string[] } }];
    expect(input.opts.count).toBe(2);
    expect(input.opts.avoid).toHaveLength(6);
    const d = await draftOf((r as { draftId: string }).draftId);
    const qs = (d!.content as { questions: { prompt: string; sources: number[] }[] }).questions;
    expect(qs).toHaveLength(8);
    expect(qs.slice(0, 6).every((q) => q.prompt.startsWith("Which describes inflation"))).toBe(true);
    // The AI's question cites the notes, now after the bank's six sources.
    expect(d!.sources[qs[7].sources[0]].resourceId).toBe("notes");
    expect(d!.status).toBe("draft");
  });

  it("puts bank questions before the AI's when merging", () => {
    const bank = { title: "b", sources: [{ resourceId: "qp", title: "", page: 1, pageLabel: "", quote: "", scope: "library" }], content: { tool: "quiz" as const, questions: [{ ...quiz(1).content.questions[0], prompt: "bank", sources: [0] }] } };
    const m = mergeQuestions(bank as never, quiz(1) as never);
    expect((m.content as { questions: { prompt: string; sources: number[] }[] }).questions.map((q) => [q.prompt, q.sources[0]])).toEqual([["bank", 0], ["AI question 1", 1]]);
  });
});

describe("when Claude has no credits", () => {
  it("gives the teacher a draft without AI, tells them why, and emails the admins once", async () => {
    generateCourseTool.mockRejectedValue(new AiCreditError());
    const r = await run("notes", 3);
    expect(r).toMatchObject({ ok: true, notice: expect.stringContaining("out of credits") });
    const d = await draftOf((r as { draftId: string }).draftId);
    expect(d).toMatchObject({ status: "draft", options: expect.objectContaining({ offline: true, notice: expect.stringContaining("out of credits") }) });
    const s = await db.select().from(t.aiSettings).get();
    expect(s?.creditErrorAt).toBeTruthy();
    expect(emails.map((e) => e.to)).toEqual(["adm@example.com"]);

    // Within 30 minutes the next request doesn't try Claude at all.
    generateCourseTool.mockClear();
    const again = await run("notes", 3);
    expect(again).toMatchObject({ ok: true, notice: expect.stringContaining("out of credits") });
    expect(generateCourseTool).not.toHaveBeenCalled();
    expect(emails).toHaveLength(1);
  });

  it("emails the admins at most every 6 hours", async () => {
    await db.update(t.aiSettings).set({ alertedAt: new Date(Date.now() - 60 * 60_000) });
    generateCourseTool.mockRejectedValue(new AiCreditError());
    await run("notes", 3);
    expect(emails).toHaveLength(0);
  });

  it("builds without AI when the monthly budget is used up", async () => {
    await db.update(t.aiSettings).set({ monthlyTokenBudget: 0 });
    const r = await run("notes", 3);
    expect(r).toMatchObject({ ok: true, notice: expect.stringContaining("budget") });
    expect(generateCourseTool).not.toHaveBeenCalled();
  });
});
