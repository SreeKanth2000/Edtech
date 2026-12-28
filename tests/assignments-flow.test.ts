import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/*
 * The whole assignments flow, with the AI mocked: a teacher posts to chosen batches with open and
 * close times; a student submits once; the AI marks it at once and the student sees only the overall
 * mark; the teacher can change any mark; the corrected sheet (right/wrong, correct answers, mark
 * scheme, feedback) reaches a student only when released for their batch or when it closes for all.
 */

let db: Db;
let close: () => void;
const current = { id: "tch", role: "teacher" as t.Role };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => current, requireRole: async () => current }));
vi.mock("@/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db")>()), getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("server-only", () => ({}));
// No real AI request: the written answer gets 3 of 4 marks with a comment.
vi.mock("@/lib/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai")>()),
  isAiConfigured: () => true,
  evaluateAttempt: async () => ({ marks: { w1: { marks: 3, comment: "Good definition; add a real example." } }, summary: "Solid answer.", notRead: [] }),
}));
vi.mock("@/lib/ai-run", () => ({ meteredAi: async (_db: unknown, _m: unknown, call: (u: () => void) => Promise<unknown>) => ({ ok: true, value: await call(() => {}) }) }));

const { publishAssessmentTo } = await import("@/lib/data/publish");
const { answerKey, assessmentPaper, correctedSheet, releaseDueResults, startPaper, studentAssessmentOverview, submitAttempt } = await import("@/lib/data/assessments");
const { publishAutoGrade, runAiReview } = await import("@/lib/attempt-review");
const { gradeAttempt, releaseCorrectedSheet } = await import("@/app/teach/courses/[courseId]/quizzes/actions");
const { eq } = await import("drizzle-orm");

const MIN = 60_000;
const stu = (id: string) => ({ id, role: "student" as t.Role });
const tch = { id: "tch", role: "teacher" as t.Role };
// Like the student pages: due releases are applied first (the /learn layout does this).
const overview = async (id: string) => {
  await releaseDueResults(db);
  return (await studentAssessmentOverview(db, id)).find((x) => x.id === "w");
};
const attemptOf = async (id: string) => (await db.select().from(t.assessmentAttempts).where(eq(t.assessmentAttempts.studentId, id)).get())!;
const gradeOf = async (attemptId: string) => (await db.select().from(t.attemptGrades).where(eq(t.attemptGrades.attemptId, attemptId)).get())!;

async function submit(student: string, answers: Record<string, string>) {
  await startPaper(db, stu(student), "w");
  const id = await submitAttempt(db, stu(student), "w", answers, []);
  // What the submit action does: mark multiple choice at once, then the AI review.
  await publishAutoGrade(id);
  await runAiReview(id);
  return id;
}

beforeAll(async () => {
  ({ db, close } = await freshDb());
  for (const [id, role] of [["tch", "teacher"], ["tch2", "teacher"], ["s1", "student"], ["s2", "student"], ["s3", "student"], ["s4", "student"]] as const) {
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
    { studentId: "s2", courseId: "c", source: "free", batchId: "b2" },
    { studentId: "s3", courseId: "c", source: "free", batchId: "b3" },
    { studentId: "s4", courseId: "c", source: "free", batchId: "b2" },
  ]);
  await db.insert(t.assessments).values({ id: "w", courseId: "c", chapterId: "ch1", kind: "test", title: "Elasticity test", createdBy: "tch" });
  await db.insert(t.assessmentQuestions).values([
    { id: "m1", assessmentId: "w", position: 0, type: "mcq", prompt: "Which is price elastic?", options: [{ id: "a", label: "Luxury cars" }, { id: "b", label: "Salt" }, { id: "c", label: "Petrol" }, { id: "d", label: "Insulin" }], answer: "a", explanation: "Many substitutes and a large share of income.", marks: 2 },
    { id: "w1", assessmentId: "w", position: 1, type: "short_answer", prompt: "Explain price elasticity of demand.", options: [], answer: "Definition (2); a real-world example (2).", explanation: null, marks: 4 },
  ]);
});

afterAll(() => close?.());

describe("the assignments flow", () => {
  it("1. goes only to the chosen batches, inside its open and close times", async () => {
    const res = await publishAssessmentTo(db, tch, "c", "w", {
      batchIds: ["b1", "b2"],
      opensAt: new Date(Date.now() - 60 * MIN).toISOString(),
      closesAt: new Date(Date.now() + 60 * MIN).toISOString(),
      timeLimitMinutes: null,
      questionsPerStudent: null,
    });
    expect(res.ok).toBe(true);
    expect(await overview("s1")).toBeTruthy();
    expect(await overview("s3")).toBeUndefined(); // Batch 3 wasn't chosen.
    expect(await startPaper(db, stu("s3"), "w")).toBeNull();
  });

  it("2–3. one attempt; marked at once; the student sees only the overall mark", async () => {
    const id = await submit("s1", { m1: "b", w1: "How much demand changes when price changes." });
    await expect(submitAttempt(db, stu("s1"), "w", {}, [])).rejects.toThrow(/already submitted/);

    const g = await gradeOf(id);
    expect([g.finalScore, g.finalMax]).toEqual([3, 6]); // MCQ wrong (0/2) + AI 3/4.
    expect(g.gradedBy).toBeNull(); // Marked by AI, waiting in the grading queue.
    const o = (await overview("s1"))!;
    expect(o.grade).toMatchObject({ score: 3, max: 6, released: false, comment: null });

    // Nothing else reaches the student's browser: no sheet, no key, a paper without answers.
    expect(await correctedSheet(db, stu("s1"), "w", "s1")).toBeNull();
    expect(await answerKey(db, stu("s1"), "w")).toBeNull();
    const paper = JSON.stringify(await assessmentPaper(db, stu("s1"), "w"));
    expect(paper).not.toMatch(/"answer"|"explanation"|Many substitutes|Definition \(2\)/);
    // Another student can't read it either.
    expect(await correctedSheet(db, stu("s2"), "w", "s1")).toBeNull();
  });

  it("5. the teacher can change any mark and the student's overall mark follows", async () => {
    const at = await attemptOf("s1");
    const res = await gradeAttempt("c", "w", at.id, { m1: { marks: 0, comment: "" }, w1: { marks: 4, comment: "Full marks after checking." } }, "Well argued.", true);
    expect(res.ok).toBe(true);
    const o = (await overview("s1"))!;
    expect(o.grade).toMatchObject({ score: 4, max: 6, byTeacher: true, released: false });
    // A later AI re-mark never replaces the teacher's grade.
    await publishAutoGrade(at.id, { w1: { marks: 1, comment: "x" } });
    expect((await gradeOf(at.id)).finalScore).toBe(4);
  });

  it("4. 'Release corrected sheet' opens it for that batch only", async () => {
    const id2 = await submit("s2", { m1: "a", w1: "Responsiveness of demand to price." });
    // Not a batch this teacher teaches.
    expect((await releaseCorrectedSheet("c", "w", ["b3"])).ok).toBe(false);
    expect((await releaseCorrectedSheet("c", "w", ["b1"])).ok).toBe(true);

    const sheet = (await correctedSheet(db, stu("s1"), "w", "s1"))!;
    const byId = Object.fromEntries(sheet.map((q) => [q.id, q]));
    expect(byId.m1.answer).toBe("a");
    expect(byId.w1.answer).toBe("Definition (2); a real-world example (2).");
    expect(byId.m1.explanation).toMatch(/substitutes/);
    expect((await overview("s1"))!.grade).toMatchObject({ released: true, comment: "Well argued." });
    // Batch 2 still waits, and releasing confirmed nothing on the teacher's behalf.
    expect(await correctedSheet(db, stu("s2"), "w", "s2")).toBeNull();
    expect((await gradeOf(id2)).gradedBy).toBeNull();
  });

  it("4. closing releases it for everyone, but only after the last moment anyone can submit", async () => {
    await startPaper(db, stu("s4"), "w"); // s4 opened the paper before the close.
    await db.update(t.assessments).set({ closesAt: new Date(Date.now() - 30_000) }).where(eq(t.assessments.id, "w"));
    // Still inside the submit grace: no sheet yet, so nobody can pass answers to a late submitter.
    expect(await correctedSheet(db, stu("s2"), "w", "s2")).toBeNull();

    await db.update(t.assessments).set({ closesAt: new Date(Date.now() - 2 * MIN) }).where(eq(t.assessments.id, "w"));
    // 2. Too late to submit.
    await expect(submitAttempt(db, stu("s4"), "w", { m1: "a" }, [])).rejects.toThrow(/Time is up/);
    const sheet = await correctedSheet(db, stu("s2"), "w", "s2");
    expect(sheet?.length).toBe(2);
    expect((await overview("s2"))!.grade).toMatchObject({ score: 5, max: 6, released: true });
  });
});
