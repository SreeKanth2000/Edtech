import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/**
 * Student dashboard and teacher "Enrolled students" changes:
 * teachers open batches and move only their own students between their own
 * batches; quizzes are graded automatically (answer key, or the AI against the
 * mark scheme) without ever replacing a teacher's grade; the Assignments list
 * shows shared quizzes with published grades only; shared files keep their
 * chapter and lesson; quizzes honour the chosen number of options.
 */
let db: Db;
let close: () => void;
vi.mock("@/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db")>()), getDb: () => db }));
vi.mock("@/lib/email", () => ({ sendEmail: async () => {} }));
vi.mock("@/lib/ai", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/ai")>()), isAiConfigured: () => false }));

const P = await import("@/lib/permissions");
const B = await import("@/lib/data/batches");
const { publishAutoGrade } = await import("@/lib/attempt-review");
const { studentAssessmentOverview } = await import("@/lib/data/assessments");
const { studentCourseResources } = await import("@/lib/data/course-resources");
const { offlineTool } = await import("@/lib/bank/offline");

const teacher = (id: string) => ({ id, role: "teacher" as const });

async function person(id: string, role: t.Role) {
  await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
  await db.insert(t.profiles).values({ id, role, fullName: id.toUpperCase() });
  if (role === "student") await db.insert(t.students).values({ profileId: id });
  if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
}

beforeAll(async () => {
  ({ db, close } = await freshDb());
  await person("admin", "admin");
  for (const id of ["ta", "tb"]) await person(id, "teacher");
  for (const id of ["s1", "s2", "s3"]) await person(id, "student");
  await db.insert(t.courses).values({ id: "c", slug: "c", title: "IB Economics", subject: "Economics", status: "published" });
  await db.insert(t.courseTeachers).values([
    { courseId: "c", teacherId: "ta" },
    { courseId: "c", teacherId: "tb" },
  ]);
  await db.insert(t.batches).values([
    { id: "a1", courseId: "c", number: 1, name: "IB Economics – Batch 1", teacherId: "ta" },
    { id: "b1", courseId: "c", number: 2, name: "IB Economics – Batch 2", teacherId: "tb" },
  ]);
  await db.insert(t.enrolments).values([
    { studentId: "s1", courseId: "c", source: "free", batchId: "a1" },
    { studentId: "s2", courseId: "c", source: "free", batchId: "b1" },
    { studentId: "s3", courseId: "c", source: "free", batchId: null },
  ]);
  await db.insert(t.chapters).values({ id: "ch", courseId: "c", title: "Demand", position: 0 });
  await db.insert(t.lessons).values({ id: "l1", courseId: "c", chapterId: "ch", title: "Price elasticity", kind: "notes", position: 0 });
});
afterAll(() => close());

describe("teachers manage their own batches", () => {
  it("a teacher of the course may open a batch; others may not", async () => {
    expect(await P.canCreateBatch(db, teacher("ta"), "c")).toBe(true);
    expect(await P.canCreateBatch(db, teacher("stranger"), "c")).toBe(false);
    expect(await P.canCreateBatch(db, { id: "admin", role: "admin" }, "c")).toBe(true);
  });
  it("a teacher moves their own student only into their own batch", async () => {
    const made = await B.createBatch(db, "c", "ta");
    if (!made.ok) throw new Error(made.error);
    expect(await P.canMoveStudentToBatch(db, teacher("ta"), { studentId: "s1", courseId: "c", batchId: made.id! })).toBe(true);
    // Not into another teacher's batch.
    expect(await P.canMoveStudentToBatch(db, teacher("ta"), { studentId: "s1", courseId: "c", batchId: "b1" })).toBe(false);
    // Not another teacher's student.
    expect(await P.canMoveStudentToBatch(db, teacher("ta"), { studentId: "s2", courseId: "c", batchId: made.id! })).toBe(false);
    // Admin: anyone, anywhere.
    expect(await P.canMoveStudentToBatch(db, { id: "admin", role: "admin" }, { studentId: "s2", courseId: "c", batchId: made.id! })).toBe(true);
  });
  it("a student still waiting for a batch can be placed by a teacher of the course", async () => {
    // Opening TA's batch above placed s3; check the rule on a fresh waiting student.
    await db.update(t.enrolments).set({ batchId: null }).where(eq(t.enrolments.studentId, "s3"));
    expect(await P.canMoveStudentToBatch(db, teacher("ta"), { studentId: "s3", courseId: "c", batchId: "a1" })).toBe(true);
    expect(await P.canMoveStudentToBatch(db, teacher("tb"), { studentId: "s3", courseId: "c", batchId: "a1" })).toBe(false);
  });
});

describe("automatic grading", () => {
  async function paper(id: string, types: ("mcq" | "short_answer")[]) {
    await db.insert(t.assessments).values({ id, courseId: "c", chapterId: "ch", kind: "quiz", title: `Quiz ${id}`, status: "published", publishedAt: new Date() });
    await db.insert(t.assessmentQuestions).values(
      types.map((type, i) => ({
        id: `${id}-q${i}`,
        assessmentId: id,
        position: i,
        type,
        prompt: `Q${i}`,
        options: type === "mcq" ? [{ id: "a", label: "A" }, { id: "b", label: "B" }] : [],
        answer: type === "mcq" ? "a" : "Model answer",
        marks: type === "mcq" ? 1 : 4,
      })),
    );
  }
  async function attempt(id: string, assessmentId: string, answers: Record<string, string>) {
    await db.insert(t.assessmentAttempts).values({ id, assessmentId, studentId: "s1", answers, score: 0, maxScore: 0 });
  }
  const grade = (id: string) => db.select().from(t.attemptGrades).where(eq(t.attemptGrades.attemptId, id)).get();

  it("multiple choice is marked from the answer key at once, but held back for the teacher", async () => {
    await paper("mc", ["mcq", "mcq"]);
    await attempt("at-mc", "mc", { "mc-q0": "a", "mc-q1": "b" });
    expect(await publishAutoGrade("at-mc")).toBe(true);
    const g = await grade("at-mc");
    expect([g?.finalScore, g?.finalMax, g?.gradedBy]).toEqual([1, 2, null]);
    // Results reach students only after the teacher confirms them and the quiz closes (or is released).
    expect(g?.publishedAt).toBeNull();
  });
  it("written answers wait for the AI or the teacher", async () => {
    await paper("wr", ["mcq", "short_answer"]);
    await attempt("at-wr", "wr", { "wr-q0": "a", "wr-q1": "Because…" });
    expect(await publishAutoGrade("at-wr")).toBe(false);
    expect(await grade("at-wr")).toBeUndefined();
  });
  it("the AI's marks against the mark scheme become the published grade", async () => {
    expect(await publishAutoGrade("at-wr", { "wr-q0": { marks: 1, comment: "Right" }, "wr-q1": { marks: 3, comment: "Good, add a diagram" } })).toBe(true);
    const g = await grade("at-wr");
    expect([g?.finalScore, g?.finalMax, g?.gradedBy]).toEqual([4, 5, null]);
    expect(g?.questionMarks["wr-q1"]?.comment).toBe("Good, add a diagram");
  });
  it("a teacher's grade is never replaced by a later AI grade", async () => {
    await db.update(t.attemptGrades).set({ finalScore: 5, gradedBy: "ta" }).where(eq(t.attemptGrades.attemptId, "at-wr"));
    await publishAutoGrade("at-wr", { "wr-q0": { marks: 0, comment: "" }, "wr-q1": { marks: 0, comment: "" } });
    const g = await grade("at-wr");
    expect([g?.finalScore, g?.gradedBy]).toEqual([5, "ta"]);
  });
});

describe("the student's Assignments list", () => {
  it("shows shared quizzes with their grade and who marked it, once released", async () => {
    await db.update(t.attemptGrades).set({ publishedAt: new Date() });
    const list = await studentAssessmentOverview(db, "s1");
    const mc = list.find((p) => p.id === "mc");
    const wr = list.find((p) => p.id === "wr");
    expect(mc?.course.title).toBe("IB Economics");
    expect(mc?.chapter).toBe("Demand");
    expect(mc?.grade).toMatchObject({ score: 1, max: 2, byTeacher: false });
    expect(wr?.grade).toMatchObject({ score: 5, byTeacher: true });
  });
  it("shows the overall mark before release, but not the teacher's comment", async () => {
    await db.update(t.attemptGrades).set({ publishedAt: null, teacherComment: "See me" }).where(eq(t.attemptGrades.attemptId, "at-mc"));
    const mc = (await studentAssessmentOverview(db, "s1")).find((p) => p.id === "mc");
    expect(mc?.grade).toMatchObject({ score: 1, max: 2, released: false, comment: null });
    expect(mc?.submittedAt).toBeTruthy();
  });
  it("lists nothing for a student in no course", async () => {
    await person("s9", "student");
    expect(await studentAssessmentOverview(db, "s9")).toEqual([]);
  });
});

describe("shared files keep their chapter and lesson", () => {
  it("returns the lesson and chapter a teacher tagged", async () => {
    await db.insert(t.courseResources).values({
      id: "r1",
      courseId: "c",
      chapterId: "ch",
      lessonId: "l1",
      title: "PED worksheet",
      kind: "pdf",
      scope: "private",
      uploadedBy: "ta",
      fileName: "ped.pdf",
      contentType: "application/pdf",
      sizeBytes: 100,
      storageKey: "resources/c/r1/ped.pdf",
      status: "ready",
    });
    const s1Batch = (await db.select({ b: t.enrolments.batchId }).from(t.enrolments).where(eq(t.enrolments.studentId, "s1")).get())!.b!;
    await db.insert(t.courseResourceShares).values({ resourceId: "r1", batchId: s1Batch, enabled: true });
    const [r] = await studentCourseResources(db, "s1", "c");
    expect([r?.chapterId, r?.lessonId]).toEqual(["ch", "l1"]);
    // Another batch's student doesn't get it.
    expect(await studentCourseResources(db, "s2", "c")).toEqual([]);
  });
});

describe("quiz options", () => {
  it("without AI, a quiz only takes four-option bank questions (A–D), cleaned and checked", async () => {
    const offering = await db.select({ id: t.offerings.id, subjectId: t.offerings.subjectId, programmeId: t.offerings.programmeId, boardId: t.offerings.boardId }).from(t.offerings).get();
    await db.insert(t.courseResources).values({
      id: "paper",
      courseId: "c",
      title: "Past paper",
      kind: "pdf",
      fileName: "p.pdf",
      contentType: "application/pdf",
      sizeBytes: 1,
      storageKey: "resources/c/paper/p.pdf",
      status: "ready",
    });
    const q = (n: number, options: string[]) => ({
      resourceId: "paper",
      subjectId: offering!.subjectId,
      programmeId: offering!.programmeId,
      boardId: offering!.boardId,
      number: String(n),
      type: "mcq" as const,
      prompt: `Which statement best describes inflation in case ${n}?`,
      options,
      explanation: "Inflation is a sustained rise in the general price level.",
      correct: 0,
      answerStatus: "official" as const,
      marks: 1,
      page: 1,
    });
    const four = ["A rise in the general price level", "A fall in output", "A rise in exports", "A fall in taxes"];
    await db.insert(t.paperQuestions).values([q(1, four), q(2, four.slice(0, 3)), q(3, four), { ...q(4, four), prompt: "INSTRUCTIONS TO CANDIDATES\nAnswer all questions." }]);
    const bank = { subjectId: offering!.subjectId, programmeId: null, boardId: null, level: null, paper: null, viewerId: "ta" };
    const run = (optionCount: number) => offlineTool(db, { tool: "quiz", question: "", topic: "inflation", count: 5, minutes: 60, passages: [], bank, paper: null, optionCount });
    const r = await run(4);
    const qs = r?.content.tool === "quiz" ? r.content.questions : [];
    // The three-option question and the instructions-only one are left out.
    expect(qs.map((x) => x.options.length)).toEqual([4, 4]);
    expect(qs.some((x) => /INSTRUCTIONS/.test(x.prompt))).toBe(false);
  });
});
