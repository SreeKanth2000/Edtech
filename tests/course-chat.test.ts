import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/*
 * The course chat on a teacher's course page: a request is read with plain
 * rules, a missing detail is asked for once, the result is a "chat" draft the
 * teacher keeps, approves or shares with one of their batches, and each
 * teacher has their own history per course.
 */

let db: Db;
let close: () => void;
const current = { id: "tch", role: "teacher" as t.Role };
const runs: Record<string, unknown>[] = [];

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => current, requireRole: async () => current }));
vi.mock("@/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db")>()), getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const QUIZ = {
  tool: "quiz",
  questions: [
    { prompt: "What does PED measure?", options: ["Responsiveness of demand to price", "Supply", "Income", "Tax"], correct: 0, explanation: "Definition.", difficulty: "easy", sources: [] },
  ],
};

// The assistant itself (question bank + AI) is tested elsewhere: here it just saves a draft.
vi.mock("@/app/teach/courses/[courseId]/assistant/actions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/teach/courses/[courseId]/assistant/actions")>()),
  runAssistant: async (courseId: string, input: Record<string, unknown>) => {
    runs.push(input);
    const id = `d${runs.length}`;
    const content = input.tool === "slides" ? { tool: "slides", slides: [{ title: "Elasticity", bullets: ["PED"], notes: "", sources: [] }] } : QUIZ;
    await db.insert(t.aiDrafts).values({ id, courseId, chapterId: (input.chapterId as string) ?? null, createdBy: current.id, tool: input.tool as (typeof t.AI_TOOLS)[number], title: `Draft ${runs.length}`, content, status: input.fromChat ? "chat" : "draft" });
    return { ok: true, draftId: id };
  },
}));

const chat = await import("@/app/teach/courses/[courseId]/chat/actions");
const { loadChat } = await import("@/app/teach/courses/[courseId]/chat/data");
const { canReadPublishedAiDraft, canShareDraftWithBatch } = await import("@/lib/permissions");
const { chatSuggestions } = await import("@/lib/chat/suggestions");
const { parseChat } = await import("@/lib/chat/intent");
const { eq } = await import("drizzle-orm");

const as = (id: string, role: t.Role = "teacher") => Object.assign(current, { id, role });

beforeAll(async () => {
  ({ db, close } = await freshDb());
  for (const [id, role] of [["tch", "teacher"], ["tch2", "teacher"], ["stu", "student"], ["stu2", "student"], ["adm", "admin"]] as const) {
    await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
    await db.insert(t.profiles).values({ id, role, fullName: id.toUpperCase() });
    if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
    if (role === "student") await db.insert(t.students).values({ profileId: id });
  }
  await db.insert(t.courses).values([
    { id: "c", slug: "c", title: "IB Economics", subject: "Economics", status: "published" },
    { id: "other", slug: "other", title: "IGCSE Business", subject: "Business", status: "published" },
  ]);
  await db.insert(t.courseTeachers).values([
    { courseId: "c", teacherId: "tch" },
    { courseId: "c", teacherId: "tch2" },
    { courseId: "other", teacherId: "tch" },
  ]);
  await db.insert(t.chapters).values([
    { id: "ch1", courseId: "c", title: "Unit 1: Markets", position: 0 },
    { id: "ch2", courseId: "c", title: "Unit 2: Macroeconomics", position: 1 },
  ]);
  await db.insert(t.lessons).values({ id: "l1", courseId: "c", chapterId: "ch1", title: "Price elasticity", kind: "notes", position: 0 });
  await db.insert(t.batches).values([
    { id: "b1", courseId: "c", name: "IB Economics – Batch 1", teacherId: "tch" },
    { id: "b2", courseId: "c", name: "IB Economics – Batch 2", teacherId: "tch2" },
    { id: "bx", courseId: "other", name: "IGCSE Business – Batch 1", teacherId: "tch" },
  ]);
  await db.insert(t.enrolments).values([
    { studentId: "stu", courseId: "c", source: "free", batchId: "b1" },
    { studentId: "stu2", courseId: "c", source: "free", batchId: "b2" },
  ]);
});
afterAll(() => close());
beforeEach(() => as("tch"));

describe("sharing a result with a batch (permissions)", () => {
  it("lets a teacher share only with their own batches of the course", async () => {
    const tch = { id: "tch", role: "teacher" as const };
    expect(await canShareDraftWithBatch(db, tch, { courseId: "c", batchId: "b1" })).toBe(true);
    expect(await canShareDraftWithBatch(db, tch, { courseId: "c", batchId: "b2" })).toBe(false); // another teacher's batch
    expect(await canShareDraftWithBatch(db, tch, { courseId: "c", batchId: "bx" })).toBe(false); // another course's batch
    // "Everyone on the course" would reach the other teacher's students.
    expect(await canShareDraftWithBatch(db, tch, { courseId: "c", batchId: null })).toBe(false);
    expect(await canShareDraftWithBatch(db, tch, { courseId: "other", batchId: null })).toBe(true); // only teacher there
  });

  it("lets an admin share with any batch or everyone, and never a student", async () => {
    const adm = { id: "adm", role: "admin" as const };
    expect(await canShareDraftWithBatch(db, adm, { courseId: "c", batchId: "b2" })).toBe(true);
    expect(await canShareDraftWithBatch(db, adm, { courseId: "c", batchId: null })).toBe(true);
    expect(await canShareDraftWithBatch(db, { id: "stu", role: "student" }, { courseId: "c", batchId: "b1" })).toBe(false);
  });

  it("shows a batch's notes only to students in that batch", async () => {
    const d = { courseId: "c", tool: "notes", status: "published", batchId: "b1" };
    expect(await canReadPublishedAiDraft(db, { id: "stu", role: "student" }, d)).toBe(true);
    expect(await canReadPublishedAiDraft(db, { id: "stu2", role: "student" }, d)).toBe(false);
    expect(await canReadPublishedAiDraft(db, { id: "stu2", role: "student" }, { ...d, batchId: null })).toBe(true);
    expect(await canReadPublishedAiDraft(db, { id: "stu", role: "student" }, { ...d, status: "chat" })).toBe(false);
  });
});

describe("the course chat", () => {
  it("asks once for what's missing, then runs the request with the answer", async () => {
    const first = await chat.sendChatMessage("c", "Create a quiz from Unit 1");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.messages.map((m) => [m.role, m.kind])).toEqual([
      ["teacher", "text"],
      ["assistant", "follow_up"],
    ]);
    expect(first.messages[1].text).toMatch(/how many questions/i);
    expect(runs).toHaveLength(0);

    const second = await chat.sendChatMessage("c", "10");
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(runs.at(-1)).toMatchObject({ tool: "quiz", count: 10, optionCount: 4, chapterId: "ch1", fromChat: true, fresh: false });
    const result = second.messages[1];
    expect([result.kind, result.draft?.status, result.scope?.chapterId, result.canRegenerate]).toEqual(["draft", "chat", "ch1", true]);
    expect(second.suggestions.length).toBeGreaterThan(0);
  });

  it("uses the unit or lesson picked on the map for \"this lesson\"", async () => {
    const res = await chat.sendChatMessage("c", "Slides on this lesson", { chapterId: "ch1", lessonId: "l1" });
    expect(res.ok && res.messages[1].kind).toBe("draft");
    expect(runs.at(-1)).toMatchObject({ tool: "slides", chapterId: "ch1", lessonId: "l1" });
  });

  it("keeps each teacher's history separate", async () => {
    const mine = await loadChat(db, "c", "tch");
    expect(mine.map((m) => m.kind)).toEqual(["text", "follow_up", "text", "draft", "text", "draft"]);
    expect(await loadChat(db, "c", "tch2")).toEqual([]);
    as("tch2");
    const res = await chat.regenerateChatMessage("c", mine[3].id);
    expect(res.ok).toBe(false); // not their message
  });

  it("regenerates a result fresh (not from the result cache)", async () => {
    const [, , , quiz] = await loadChat(db, "c", "tch");
    const res = await chat.regenerateChatMessage("c", quiz.id);
    expect(res.ok).toBe(true);
    expect(runs.at(-1)).toMatchObject({ tool: "quiz", count: 10, optionCount: 4, fresh: true });
  });

  const win = (batchIds: string[]) => ({
    batchIds,
    opensAt: new Date(Date.now() - 60_000).toISOString(),
    closesAt: new Date(Date.now() + 86_400_000).toISOString(),
    timeLimitMinutes: 20,
    questionsPerStudent: null,
  });

  it("saves, approves and shares a quiz with one batch", async () => {
    const quiz = (await loadChat(db, "c", "tch")).find((m) => m.draft?.tool === "quiz")!.draft!;
    expect(await chat.keepChatDraft("c", quiz.id)).toEqual({ ok: true, status: "draft" });

    const approved = await chat.approveChatDraft("c", quiz.id);
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;
    expect(approved.status).toBe("approved");
    const assessmentId = approved.assessmentId!;
    expect((await db.select().from(t.assessments).where(eq(t.assessments.id, assessmentId)).get())?.status).toBe("draft");

    // Never without a choice of batch, nor to another teacher's batch.
    expect((await chat.shareChatDraft("c", quiz.id, win([]))).ok).toBe(false);
    expect((await chat.shareChatDraft("c", quiz.id, win(["b2"]))).ok).toBe(false);
    expect((await chat.shareChatDraft("c", quiz.id, win(["b1", "b2"]))).ok).toBe(false);
    expect(await chat.shareChatDraft("c", quiz.id, win(["b1"]))).toEqual({ ok: true, status: "published", assessmentId });
    const [draft, assessment] = await Promise.all([
      db.select().from(t.aiDrafts).where(eq(t.aiDrafts.id, quiz.id)).get(),
      db.select().from(t.assessments).where(eq(t.assessments.id, assessmentId)).get(),
    ]);
    expect([draft?.status, draft?.batchId, assessment?.status, assessment?.batchId, assessment?.timeLimitMinutes]).toEqual(["published", "b1", "published", "b1", 20]);
    expect(await db.select().from(t.assessmentBatches).where(eq(t.assessmentBatches.assessmentId, assessmentId))).toEqual([{ assessmentId, batchId: "b1" }]);
    expect(await db.select().from(t.aiDraftBatches).where(eq(t.aiDraftBatches.draftId, quiz.id))).toEqual([{ draftId: quiz.id, batchId: "b1" }]);
  });

  it("keeps slides with teachers", async () => {
    const slides = (await loadChat(db, "c", "tch")).find((m) => m.draft?.tool === "slides")!.draft!;
    const res = await chat.shareChatDraft("c", slides.id, win(["b1"]));
    expect(res.ok).toBe(false);
  });

  it("clears the chat but keeps results the teacher saved", async () => {
    const before = await loadChat(db, "c", "tch");
    const unsaved = before.filter((m) => m.draft?.status === "chat").map((m) => m.draft!.id);
    const saved = before.filter((m) => m.draft && m.draft.status !== "chat").map((m) => m.draft!.id);
    expect(unsaved.length).toBeGreaterThan(0);
    expect(saved.length).toBeGreaterThan(0);
    expect((await chat.clearChat("c")).ok).toBe(true);
    expect(await loadChat(db, "c", "tch")).toEqual([]);
    const left = (await db.select({ id: t.aiDrafts.id }).from(t.aiDrafts)).map((r) => r.id);
    expect(unsaved.every((id) => !left.includes(id))).toBe(true);
    expect(saved.every((id) => left.includes(id))).toBe(true);
  });

  it("refuses teachers who don't teach the course", async () => {
    as("tch2");
    expect((await chat.sendChatMessage("other", "Notes for Unit 1")).ok).toBe(false);
  });
});

describe("suggestion chips", () => {
  const course = {
    chapters: [
      { id: "ch1", title: "Unit 1: Markets" },
      { id: "ch2", title: "Unit 2: Macroeconomics" },
      { id: "ch3", title: "Unit 3: The global economy" },
    ],
    lessons: [
      { id: "l1", chapterId: "ch1", title: "Price elasticity" },
      { id: "l2", chapterId: "ch2", title: "Inflation" },
    ],
    books: [],
  };

  it("offers 4–6 distinct, complete requests from the course's units and lessons", () => {
    const chips = chatSuggestions(course, [], 0);
    expect(chips.length).toBeGreaterThanOrEqual(4);
    expect(chips.length).toBeLessThanOrEqual(6);
    expect(new Set(chips.map((c) => c.text)).size).toBe(chips.length);
    // Each one runs as it is: no follow-up question.
    for (const c of chips) expect(parseChat(c.text, course).kind, c.text).toBe("run");
  });

  it("puts what the teacher hasn't made lately first, and changes after each request", () => {
    const chips = chatSuggestions(course, ["quiz", "quiz", "flashcards"], 0);
    expect(chips[0].tool).not.toBe("quiz");
    expect(chatSuggestions(course, [], 1).map((c) => c.text)).not.toEqual(chatSuggestions(course, [], 0).map((c) => c.text));
  });

  it("still suggests something for a course with no units yet", () => {
    const chips = chatSuggestions({ chapters: [], lessons: [], books: [] }, [], 0);
    expect(chips.length).toBeGreaterThan(0);
  });
});
