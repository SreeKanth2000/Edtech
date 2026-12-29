import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/*
 * When a teacher confirms marks they choose when the student sees the corrected sheet: now, or after
 * the closing time; for one student or a whole batch at once. The overall mark is always visible
 * right after submitting. Also the teacher's list of published tests and its status. AI is mocked.
 */

let db: Db;
let close: () => void;
const current = { id: "tch", role: "teacher" as t.Role };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => current, requireRole: async () => current }));
vi.mock("@/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db")>()), getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai")>()),
  isAiConfigured: () => true,
  evaluateAttempt: async () => ({ marks: { w1: { marks: 2, comment: "Add an example." } }, summary: "Fair.", notRead: [] }),
}));
vi.mock("@/lib/ai-run", () => ({ meteredAi: async (_db: unknown, _m: unknown, call: (u: () => void) => Promise<unknown>) => ({ ok: true, value: await call(() => {}) }) }));

const { publishAssessmentTo } = await import("@/lib/data/publish");
const { correctedSheet, releaseDueResults, startPaper, studentAssessmentOverview, submitAttempt } = await import("@/lib/data/assessments");
const { publishAutoGrade, runAiReview } = await import("@/lib/attempt-review");
const { confirmBatchMarks, gradeAttempt } = await import("@/app/teach/courses/[courseId]/tests/actions");
const { publishedTests, testStatus } = await import("@/lib/data/published-tests");
const { eq } = await import("drizzle-orm");

const MIN = 60_000;
const stu = (id: string) => ({ id, role: "student" as t.Role });
const sheet = async (s: string) => {
  await releaseDueResults(db);
  return correctedSheet(db, stu(s), "w", s);
};
const attemptOf = async (s: string) => (await db.select().from(t.assessmentAttempts).where(eq(t.assessmentAttempts.studentId, s)).get())!;

async function submit(student: string) {
  await startPaper(db, stu(student), "w");
  const id = await submitAttempt(db, stu(student), "w", { m1: "a", w1: "Demand responds to price." }, []);
  await publishAutoGrade(id);
  await runAiReview(id);
  return id;
}

beforeAll(async () => {
  ({ db, close } = await freshDb());
  for (const [id, role] of [["tch", "teacher"], ["tch2", "teacher"], ["s1", "student"], ["s2", "student"], ["s3", "student"], ["s4", "student"], ["s5", "student"]] as const) {
    await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
    await db.insert(t.profiles).values({ id, role, fullName: id.toUpperCase() });
    if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
    if (role === "student") await db.insert(t.students).values({ profileId: id });
  }
  await db.insert(t.courses).values({ id: "c", slug: "c", title: "IB Economics", subject: "Economics", status: "published" });
  await db.insert(t.courseTeachers).values([
    { courseId: "c", teacherId: "tch" },
    { courseId: "c", teacherId: "tch2" },
  ]);
  await db.insert(t.chapters).values({ id: "ch1", courseId: "c", title: "Unit 1: Markets", position: 0 });
  await db.insert(t.batches).values([
    { id: "b1", courseId: "c", name: "IB Economics – Batch 1", teacherId: "tch" },
    { id: "b2", courseId: "c", name: "IB Economics – Batch 2", teacherId: "tch" },
    { id: "b3", courseId: "c", name: "IB Economics – Batch 3", teacherId: "tch2" },
  ]);
  await db.insert(t.enrolments).values([
    { studentId: "s1", courseId: "c", source: "free", batchId: "b1" },
    { studentId: "s2", courseId: "c", source: "free", batchId: "b1" },
    { studentId: "s3", courseId: "c", source: "free", batchId: "b2" },
    { studentId: "s4", courseId: "c", source: "free", batchId: "b2" },
    { studentId: "s5", courseId: "c", source: "free", batchId: "b3" },
  ]);
  await db.insert(t.assessments).values({ id: "w", courseId: "c", chapterId: "ch1", kind: "test", title: "Elasticity test", createdBy: "tch" });
  await db.insert(t.assessmentQuestions).values([
    { id: "m1", assessmentId: "w", position: 0, type: "mcq", prompt: "Which is price elastic?", options: [{ id: "a", label: "Luxury cars" }, { id: "b", label: "Salt" }], answer: "a", explanation: "Many substitutes.", marks: 2 },
    { id: "w1", assessmentId: "w", position: 1, type: "short_answer", prompt: "Explain price elasticity of demand.", options: [], answer: "Definition (2); example (2).", explanation: null, marks: 4 },
  ]);
  // Posted to all three batches (Batch 3 is another teacher's), as an admin can.
  const res = await publishAssessmentTo(db, { id: "adm", role: "admin" as t.Role }, "c", "w", {
    batchIds: ["b1", "b2", "b3"],
    opensAt: new Date(Date.now() - 60 * MIN).toISOString(),
    closesAt: new Date(Date.now() + 60 * MIN).toISOString(),
    timeLimitMinutes: null,
    questionsPerStudent: null,
  });
  expect(res.ok).toBe(true);
  for (const s of ["s1", "s2", "s3", "s4", "s5"]) await submit(s);
});

afterAll(() => close?.());

const confirm = (s: string, release: "now" | "close") =>
  attemptOf(s).then((a) => gradeAttempt("c", "w", a.id, { m1: { marks: 2, comment: "" }, w1: { marks: 2, comment: "Add an example." } }, "", true, release));

describe("corrected sheet release", () => {
  it("students see their overall mark straight after submitting, never the sheet", async () => {
    await releaseDueResults(db);
    const o = (await studentAssessmentOverview(db, "s1")).find((x) => x.id === "w")!;
    expect(o.grade).toMatchObject({ score: 4, max: 6, released: false });
    expect(await sheet("s1")).toBeNull();
  });

  it("'After the closing time' keeps the sheet back until it closes", async () => {
    expect((await confirm("s2", "close")).ok).toBe(true);
    expect(await sheet("s2")).toBeNull();
  });

  it("'Now' shows this one student's sheet at once, and no one else's", async () => {
    expect((await confirm("s1", "now")).ok).toBe(true);
    expect(await sheet("s1")).not.toBeNull();
    expect(await sheet("s2")).toBeNull(); // Same batch, confirmed for after closing.
    expect(await sheet("s3")).toBeNull();
    const o = (await studentAssessmentOverview(db, "s1")).find((x) => x.id === "w")!;
    expect(o.grade?.released).toBe(true);
  });

  it("a whole batch at once: confirms every marked attempt and releases now", async () => {
    // Not a batch this teacher teaches.
    expect((await confirmBatchMarks("c", "w", "b3", "now")).ok).toBe(false);
    const res = await confirmBatchMarks("c", "w", "b2", "now");
    expect(res).toMatchObject({ ok: true, confirmed: 2, waiting: 0 });
    expect(await sheet("s3")).not.toBeNull();
    expect(await sheet("s4")).not.toBeNull();
    expect(await sheet("s5")).toBeNull(); // Batch 3.
    const g = await db.select().from(t.attemptGrades).where(eq(t.attemptGrades.attemptId, (await attemptOf("s3")).id)).get();
    expect(g?.gradedBy).toBe("tch");
  });

  it("a whole batch 'after closing' confirms without releasing; 'now' later releases the rest", async () => {
    current.id = "tch2";
    const res = await confirmBatchMarks("c", "w", "b3", "close");
    expect(res).toMatchObject({ ok: true, confirmed: 1 });
    expect(await sheet("s5")).toBeNull();
    current.id = "tch";
    const later = await confirmBatchMarks("c", "w", "b1", "now");
    expect(later).toMatchObject({ ok: true, confirmed: 0 }); // Both already confirmed one by one.
    expect(await sheet("s2")).not.toBeNull(); // Released now with the batch.
  });

  it("closing releases every remaining sheet", async () => {
    await db.update(t.assessments).set({ closesAt: new Date(Date.now() - 10 * MIN) }).where(eq(t.assessments.id, "w"));
    expect(await sheet("s5")).not.toBeNull();
  });
});

describe("published tests list", () => {
  const now = new Date("2026-12-29T10:00:00Z");
  const at = (m: number) => new Date(now.getTime() + m * MIN);

  it("works out Scheduled, Open, Closed and Results released", () => {
    const x = { batchesReleased: false, submissions: 2, sheetsOut: 0 };
    expect(testStatus({ opensAt: at(10), closesAt: at(60), resultsReleasedAt: null }, x, now)).toBe("scheduled");
    expect(testStatus({ opensAt: at(-10), closesAt: at(60), resultsReleasedAt: null }, x, now)).toBe("open");
    expect(testStatus({ opensAt: at(-60), closesAt: at(-10), resultsReleasedAt: null }, x, now)).toBe("closed"); // Some not marked yet.
    expect(testStatus({ opensAt: at(-60), closesAt: at(-10), resultsReleasedAt: null }, { ...x, sheetsOut: 2 }, now)).toBe("released");
    expect(testStatus({ opensAt: at(-10), closesAt: at(60), resultsReleasedAt: null }, { ...x, batchesReleased: true }, now)).toBe("released");
    expect(testStatus({ opensAt: at(-10), closesAt: null, resultsReleasedAt: at(-1) }, x, now)).toBe("released");
  });

  it("lists the teacher's published tests with batches and submissions, and filters them", async () => {
    await db.insert(t.assessments).values({ id: "d", courseId: "c", chapterId: "ch1", kind: "quiz", title: "Draft quiz", createdBy: "tch" });
    const rows = await publishedTests(db, "tch");
    expect(rows.map((r) => r.id)).toEqual(["w"]); // Drafts aren't listed.
    expect(rows[0]).toMatchObject({ title: "Elasticity test", type: "Test", courseTitle: "IB Economics", submissions: 5, status: "released" });
    expect(rows[0].batches.map((b) => b.name)).toEqual(expect.arrayContaining(["IB Economics – Batch 1", "IB Economics – Batch 3"]));
    expect(await publishedTests(db, "tch", { batch: "b2" })).toHaveLength(1);
    expect(await publishedTests(db, "tch", { status: "open" })).toHaveLength(0);
    expect(await publishedTests(db, "tch", { course: "other" })).toHaveLength(0);
    expect(await publishedTests(db, "nobody")).toHaveLength(0);
  });
});
