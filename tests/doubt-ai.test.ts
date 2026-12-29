import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/*
 * AI answers to students' doubts:
 *   - posting a doubt queues an AI answer; the AI reads only the Library files
 *     of the student's course (never a teacher's own files, never another course)
 *   - covered → "AI answer" beside the question, naming sources without quoting them
 *   - not covered, out of credits or over budget → no guess; it waits for the teacher
 *   - only the student's routed teacher (or an admin) approves or corrects it
 */

let db: Db;
let close: () => void;
let current: { id: string; role: t.Role } | null = null;
const ai = { ask: vi.fn() };
const enqueued: { type: string; doubtId: string; fresh?: boolean }[] = [];

vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => current,
  getActor: async () => current,
  requireRole: async (role: string) => {
    if (!current || (current.role !== role && current.role !== "admin")) throw new Error("NEXT_REDIRECT");
    return current;
  },
}));
vi.mock("@/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db")>()), getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, redirect: () => { throw new Error("NEXT_REDIRECT"); } }));
vi.mock("@/lib/student-uploads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/student-uploads")>()),
  verifyUploads: async () => ({ ok: true, rows: [] }),
}));
vi.mock("@/lib/jobs/queue", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/jobs/queue")>()),
  enqueue: async (job: { type: string; doubtId: string; fresh?: boolean }) => void enqueued.push(job),
}));
vi.mock("@/lib/ai", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/ai")>()), isAiConfigured: () => true }));
vi.mock("@/lib/ai-course", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai-course")>()),
  askCourse: (...a: unknown[]) => ai.ask(...a),
}));

const { postDoubt } = await import("@/app/learn/doubts/actions");
const { retryDoubtAi, reviewDoubtAi } = await import("@/app/teach/actions");
const { answerDoubt } = await import("@/lib/doubts-ai");
const { doubtThreads, needsAiReview, expireStuckDoubtAi } = await import("@/lib/data/doubts");
const { AiCreditError } = await import("@/lib/ai");
const { eq } = await import("drizzle-orm");

const as = (id: string, role: t.Role) => ({ id, role });
const student = as("s1", "student");
const teacher = as("t1", "teacher");
const other = as("t2", "teacher"); // teaches the course, but not this student's batch

async function person(id: string, role: t.Role) {
  await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
  await db.insert(t.profiles).values({ id, role, fullName: id.toUpperCase() });
  if (role === "student") await db.insert(t.students).values({ profileId: id });
  if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
}
async function file(id: string, courseId: string, scope: "library" | "private", text: string, uploadedBy = "admin") {
  await db.insert(t.courseResources).values({
    id, courseId, title: `Book ${id}`, kind: "pdf", scope, uploadedBy, fileName: `${id}.pdf`, contentType: "application/pdf",
    sizeBytes: 10, storageKey: `resources/${courseId}/${id}/${id}.pdf`, status: "ready",
  });
  await db.insert(t.courseResourcePages).values({ resourceId: id, courseId, page: 3, text });
}
const doubt = (id: string) => db.select().from(t.doubts).where(eq(t.doubts.id, id)).get().then((d) => d!);
const covered = (answer: string) => ({
  content: { tool: "ask", covered: true, answer: [{ text: answer, sources: [1] }] },
  sources: [{ resourceId: "lib", title: "Book lib", page: 3, pageLabel: "page 3", quote: "secret library wording", scope: "library", chapter: "Unit 2" }],
});

async function ask(question: string) {
  current = student;
  expect(await postDoubt({ courseId: "c1", lessonId: null, question, uploadId: "u", files: [] })).toEqual({ ok: true });
  const job = enqueued.filter((j) => j.type === "doubt.ai").at(-1)!;
  expect(job).toBeTruthy();
  return job.doubtId;
}

beforeAll(async () => {
  ({ db, close } = await freshDb());
  for (const [id, role] of [["admin", "admin"], ["s1", "student"], ["t1", "teacher"], ["t2", "teacher"]] as const) await person(id, role);
  await db.insert(t.courses).values([
    { id: "c1", slug: "c1", title: "IB Economics", subject: "Economics", status: "published" },
    { id: "c2", slug: "c2", title: "IB Business Management", subject: "Business", status: "published" },
  ]);
  await db.insert(t.courseTeachers).values([{ courseId: "c1", teacherId: "t1" }, { courseId: "c1", teacherId: "t2" }]);
  await db.insert(t.batches).values([
    { id: "b1", courseId: "c1", name: "IB Economics – Batch 1", number: 1, teacherId: "t1" },
    { id: "b2", courseId: "c1", name: "IB Economics – Batch 2", number: 2, teacherId: "t2" },
  ]);
  await db.insert(t.enrolments).values({ studentId: "s1", courseId: "c1", source: "free", batchId: "b1" });
  await file("lib", "c1", "library", "Price elasticity of demand measures how responsive quantity demanded is to price.");
  await file("mine", "c1", "private", "Teacher's private price elasticity answer key.", "t1");
  await file("other", "c2", "library", "Price elasticity in another course entirely.");
});
afterAll(() => close());
beforeEach(() => {
  current = null;
  enqueued.length = 0;
  ai.ask.mockReset();
  process.env.AI_GENERATION = "true";
});

describe("AI answers a student's doubt", () => {
  it("answers from the course's Library only, and names sources without quoting them", async () => {
    const id = await ask("What does price elasticity measure?");
    expect((await doubt(id)).aiState).toBe("pending");
    ai.ask.mockResolvedValueOnce(covered("It measures how much quantity demanded responds to a price change."));
    expect(await answerDoubt(db, id)).toBe("answered");

    const passages = ai.ask.mock.calls[0][0].passages as { resourceId: string }[];
    expect(passages.map((p) => p.resourceId)).toEqual(["lib"]); // not the teacher's own file, not course c2
    expect(ai.ask.mock.calls[0][0].audience).toBe("student");

    const d = await doubt(id);
    expect(d.aiAnswer).toContain("responds to a price change");
    expect(d.aiSources).toEqual([{ resourceId: "lib", title: "Book lib", page: 3, pageLabel: "page 3", quote: "", scope: "library", chapter: "Unit 2" }]);
    expect(d.status).toBe("open"); // still the teacher's to check

    const [thread] = await doubtThreads(db, eq(t.doubts.id, id));
    expect(thread.ai).toMatchObject({ state: "answered", edited: false, reviewedBy: null });
    expect(thread.ai!.sources).toEqual([{ title: "Book lib", chapter: "Unit 2", pageLabel: "page 3" }]);
    expect(needsAiReview(thread)).toBe(true);
  });

  it("runs once even if the queue delivers the job twice", async () => {
    const id = await ask("Define price elasticity of demand.");
    ai.ask.mockResolvedValue(covered("Responsiveness of demand to price."));
    expect(await answerDoubt(db, id)).toBe("answered");
    expect(await answerDoubt(db, id)).toBeNull();
    expect(ai.ask).toHaveBeenCalledTimes(1);
  });

  it("doesn't guess when the resources don't cover it", async () => {
    const id = await ask("Explain the Laffer curve in detail");
    expect(await answerDoubt(db, id)).toBe("not_covered"); // no passage matches: Claude isn't even asked
    expect(ai.ask).not.toHaveBeenCalled();

    const id2 = await ask("Is price elasticity related to the Laffer curve?");
    ai.ask.mockResolvedValueOnce({ content: { tool: "ask", covered: false, answer: [] }, sources: [] });
    expect(await answerDoubt(db, id2)).toBe("not_covered");
    const d = await doubt(id2);
    expect([d.aiAnswer, d.status]).toEqual([null, "open"]); // waiting for the teacher
  });

  it("waits for the teacher when credits run out, the budget is used up, or AI is off", async () => {
    const id = await ask("What does price elasticity show?");
    ai.ask.mockRejectedValueOnce(new AiCreditError());
    expect(await answerDoubt(db, id)).toBe("unavailable");
    expect((await db.select().from(t.aiSettings).get())?.creditErrorAt).toBeTruthy();

    // With the credit error recorded, the next doubt doesn't call Claude at all.
    const id2 = await ask("Price elasticity of demand formula?");
    expect(await answerDoubt(db, id2)).toBe("unavailable");
    expect(ai.ask).toHaveBeenCalledTimes(1);
    await db.update(t.aiSettings).set({ creditErrorAt: null, creditErrorMessage: null });

    // A month's budget of 0 tokens: no AI.
    await db.update(t.aiSettings).set({ monthlyTokenBudget: 0 });
    const id3 = await ask("Price elasticity and revenue?");
    expect(await answerDoubt(db, id3)).toBe("unavailable");
    await db.update(t.aiSettings).set({ monthlyTokenBudget: 2_000_000 });

    // AI generation off: the doubt goes straight to the teacher, nothing is queued.
    process.env.AI_GENERATION = "false";
    current = student;
    await postDoubt({ courseId: "c1", lessonId: null, question: "Price elasticity again?", uploadId: "u", files: [] });
    expect(enqueued.filter((j) => j.type === "doubt.ai")).toHaveLength(3);
    expect(enqueued.some((j) => j.type !== "doubt.ai")).toBe(true); // admins were emailed about the credits
    const [latest] = await db.select().from(t.doubts).where(eq(t.doubts.question, "Price elasticity again?"));
    expect(latest.aiState).toBeNull();
  });
});

describe("an AI answer that never finishes", () => {
  it("shows Waiting for teacher after 5 minutes, and the hourly job stores that", async () => {
    const stuck = await ask("What is price elasticity used for?");
    const fresh = await ask("Price elasticity of supply?");
    // The Worker stopped part-way: claimed ("working") 10 minutes ago and never finished.
    await db.update(t.doubts).set({ aiState: "working", aiAt: new Date(Date.now() - 10 * 60_000) }).where(eq(t.doubts.id, stuck));

    const [a] = await doubtThreads(db, eq(t.doubts.id, stuck));
    const [b] = await doubtThreads(db, eq(t.doubts.id, fresh));
    expect(a.ai!.state).toBe("unavailable"); // no endless "The AI is reading…"
    expect(b.ai!.state).toBe("pending"); // a new one is still being answered

    expect(await expireStuckDoubtAi(db)).toBe(1);
    expect((await doubt(stuck)).aiState).toBe("unavailable");
    expect((await doubt(fresh)).aiState).toBe("pending");
  });
});

describe("the teacher checks the AI answer", () => {
  it("only the routed teacher (or an admin) approves; approving marks the doubt answered", async () => {
    const id = await ask("What does a price elasticity of -2 mean?");
    ai.ask.mockResolvedValueOnce(covered("Demand is price elastic."));
    await answerDoubt(db, id);

    current = other;
    expect((await reviewDoubtAi(id)).ok).toBe(false); // teaches the course, not this student's batch
    current = student;
    expect((await reviewDoubtAi(id)).ok).toBe(false);

    current = teacher;
    expect(await reviewDoubtAi(id)).toEqual({ ok: true });
    const d = await doubt(id);
    expect([d.aiState, d.aiReviewedBy, d.aiEdited, d.status, d.waitingSince]).toEqual(["approved", "t1", false, "answered", null]);
    const [thread] = await doubtThreads(db, eq(t.doubts.id, id));
    expect(needsAiReview(thread)).toBe(false);
  });

  it("the teacher can correct the answer; there's nothing to approve when the AI didn't answer", async () => {
    const id = await ask("Is price elasticity always negative?");
    ai.ask.mockResolvedValueOnce(covered("Yes, always."));
    await answerDoubt(db, id);
    current = teacher;
    expect((await reviewDoubtAi(id, "   ")).ok).toBe(false);
    expect(await reviewDoubtAi(id, "Usually negative; economists often quote its absolute value.")).toEqual({ ok: true });
    const d = await doubt(id);
    expect([d.aiAnswer, d.aiEdited, d.aiState]).toEqual(["Usually negative; economists often quote its absolute value.", true, "approved"]);

    const gap = await ask("Explain the Laffer curve please");
    await answerDoubt(db, gap);
    current = teacher;
    expect(await reviewDoubtAi(gap)).toMatchObject({ ok: false });
  });
});

describe("Ask AI again", () => {
  it("the routed teacher (or an admin) asks again with a fresh request; it then answers from new material", async () => {
    const id = await ask("What is demand?");
    ai.ask.mockResolvedValueOnce({ content: { tool: "ask", covered: false, answer: [] }, sources: [] });
    await answerDoubt(db, id);
    expect((await doubt(id)).aiState).toBe("not_covered");

    current = other;
    expect((await retryDoubtAi(id)).ok).toBe(false); // not this student's teacher
    current = student;
    expect((await retryDoubtAi(id)).ok).toBe(false);

    current = teacher;
    expect(await retryDoubtAi(id)).toEqual({ ok: true });
    expect((await doubt(id)).aiState).toBe("pending");
    const job = enqueued.at(-1)!;
    expect(job).toMatchObject({ type: "doubt.ai", doubtId: id, fresh: true });
    expect(await retryDoubtAi(id)).toMatchObject({ ok: false }); // already working on it

    ai.ask.mockResolvedValueOnce(covered("Demand is how much people want to buy at each price."));
    await answerDoubt(db, id, { fresh: job.fresh });
    expect(ai.ask.mock.calls.at(-1)![0]).toMatchObject({ fresh: true }); // skips the cached "not covered"
    expect((await doubt(id)).aiState).toBe("answered");
    expect(await retryDoubtAi(id)).toMatchObject({ ok: false }); // already answered
  });
});

describe("the AI's own not-covered reply", () => {
  it("is recognised from the marker, and from a mixed reply that says the resources don't cover it", async () => {
    const { saysNotCovered, NOT_COVERED_MARK } = await import("@/lib/ai-course");
    expect(saysNotCovered(NOT_COVERED_MARK)).toBe(true);
    expect(saysNotCovered("PED measures how demand changes with price. The course resources don't cover what demand means on its own.")).toBe(true);
    expect(saysNotCovered("Demand is how much people want to buy at each price, like ice cream on a hot day.")).toBe(false);
  });
});
