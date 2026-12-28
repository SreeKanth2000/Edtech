import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/*
 * Stopping answer sharing between students: quizzes go to chosen batches only, open and close at set
 * times, each student gets their own shuffled paper (optionally a random subset), one attempt, and
 * only their overall mark until the corrected sheet is released (when the quiz closes for everyone,
 * or the teacher releases it). Also the badge counts and the contents-page reader.
 */

let db: Db;
let close: () => void;
const current = { id: "tch", role: "teacher" as t.Role };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => current, requireRole: async () => current }));
vi.mock("@/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db")>()), getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("server-only", () => ({}));

const { buildPaper, checkPublishInput, partGroup, quizState, seededRandom, wholeQuestions } = await import("@/lib/quiz-window");
const { canPublishToBatches, canTakeAssessment } = await import("@/lib/permissions");
const { publishAssessmentTo } = await import("@/lib/data/publish");
const { releaseDueResults, startPaper, studentAssessments, submitAttempt } = await import("@/lib/data/assessments");
const { teacherNavCounts, studentNavCounts, markSeen, newResourcesByCourse, courseTabCounts } = await import("@/lib/data/badges");
const { parseContents, editionYear, fixLigatures } = await import("@/lib/outline/parse");
const { saveOutline } = await import("@/lib/outline/import");
const { eq } = await import("drizzle-orm");

const HOUR = 3_600_000;
const win = (batchIds: string[], extra: Partial<{ opensAt: string; closesAt: string; timeLimitMinutes: number | null; questionsPerStudent: number | null }> = {}) => ({
  batchIds,
  opensAt: new Date(Date.now() - HOUR).toISOString(),
  closesAt: new Date(Date.now() + 24 * HOUR).toISOString(),
  timeLimitMinutes: null,
  questionsPerStudent: null,
  ...extra,
});
const stu = (id: string) => ({ id, role: "student" as t.Role });
const tch = { id: "tch", role: "teacher" as t.Role };

beforeAll(async () => {
  ({ db, close } = await freshDb());
  for (const [id, role] of [["tch", "teacher"], ["tch2", "teacher"], ["s1", "student"], ["s2", "student"], ["s3", "student"], ["adm", "admin"]] as const) {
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
  ]);
  await db.insert(t.assessments).values({ id: "q", courseId: "c", chapterId: "ch1", kind: "quiz", title: "Elasticity quiz", createdBy: "tch" });
  const opts = [
    { id: "a", label: "A" },
    { id: "b", label: "B" },
    { id: "c", label: "C" },
    { id: "d", label: "D" },
  ];
  await db.insert(t.assessmentQuestions).values(
    Array.from({ length: 6 }, (_, i) => ({ id: `q${i + 1}`, assessmentId: "q", position: i, type: "mcq" as const, prompt: `Question ${i + 1}?`, options: opts, answer: "a", marks: 1 })),
  );
});

afterAll(() => close?.());

describe("quiz windows and papers", () => {
  it("knows when a quiz is upcoming, open or closed", () => {
    const now = new Date();
    const base = { status: "published", opensAt: new Date(+now + HOUR), closesAt: new Date(+now + 2 * HOUR), resultsReleasedAt: null };
    expect(quizState({ ...base, status: "draft" }, now)).toBe("draft");
    expect(quizState(base, now)).toBe("upcoming");
    expect(quizState({ ...base, opensAt: new Date(+now - HOUR) }, now)).toBe("open");
    expect(quizState({ ...base, opensAt: new Date(+now - 2 * HOUR), closesAt: new Date(+now - HOUR) }, now)).toBe("closed");
  });

  it("keeps a written question's parts together and counts it once", () => {
    const qs = [
      { id: "x1", prompt: "1(a)\nContext\n\nDefine demand." },
      { id: "x2", prompt: "1(b)\nExplain." },
      { id: "x3", prompt: "2(a)\nDefine supply." },
    ];
    expect(partGroup(qs[0].prompt, "x1")).toBe(partGroup(qs[1].prompt, "x2"));
    expect(wholeQuestions(qs)).toBe(2);
  });

  it("gives each student a shuffled paper, a random subset and shuffled options", () => {
    const qs = Array.from({ length: 10 }, (_, i) => ({ id: `q${i}`, prompt: `Q${i}`, type: "mcq", options: ["a", "b", "c", "d"].map((id) => ({ id })) }));
    const p1 = buildPaper(qs, 5, seededRandom(1));
    const p2 = buildPaper(qs, 5, seededRandom(2));
    expect(p1.questionIds).toHaveLength(5);
    expect(new Set(p1.questionIds).size).toBe(5);
    expect(p1.questionIds).not.toEqual(p2.questionIds);
    for (const id of p1.questionIds) expect([...p1.optionOrder[id]].sort()).toEqual(["a", "b", "c", "d"]);
    expect(buildPaper(qs, null, seededRandom(3)).questionIds).toHaveLength(10);
  });

  it("checks what the teacher chose when publishing", () => {
    const now = new Date();
    expect(checkPublishInput(win([]), 6, now).ok).toBe(false);
    expect(checkPublishInput(win(["b1"], { closesAt: new Date(+now - HOUR).toISOString(), opensAt: new Date(+now - 2 * HOUR).toISOString() }), 6, now).ok).toBe(false);
    expect(checkPublishInput(win(["b1"], { opensAt: new Date(+now + 3 * HOUR).toISOString(), closesAt: new Date(+now + HOUR).toISOString() }), 6, now).ok).toBe(false);
    expect(checkPublishInput(win(["b1"], { timeLimitMinutes: 20 }), 6, now).ok).toBe(true);
    expect(checkPublishInput(win(["b1"], { timeLimitMinutes: 900 }), 6, now).ok).toBe(false);
    expect(checkPublishInput(win(["b1"]), 0, now).ok).toBe(false);
    const ok = checkPublishInput(win(["b1", "b1"], { questionsPerStudent: 6 }), 6, now);
    expect(ok.ok && ok.value).toMatchObject({ batchIds: ["b1"], questionsPerStudent: null }); // the whole set: no subset
  });
});

describe("publishing to batches", () => {
  it("never publishes without a batch, or to another teacher's batch", async () => {
    expect(await canPublishToBatches(db, tch, { courseId: "c", batchIds: [] })).toBe(false);
    expect(await canPublishToBatches(db, tch, { courseId: "c", batchIds: ["b1", "b3"] })).toBe(false);
    expect(await canPublishToBatches(db, tch, { courseId: "c", batchIds: ["b1", "b2"] })).toBe(true);
    expect(await canPublishToBatches(db, { id: "adm", role: "admin" }, { courseId: "c", batchIds: ["b3"] })).toBe(true);
    expect((await publishAssessmentTo(db, tch, "c", "q", win(["b3"]))).ok).toBe(false);
  });

  it("shows the quiz only to the chosen batches", async () => {
    const res = await publishAssessmentTo(db, tch, "c", "q", win(["b1", "b2"], { timeLimitMinutes: 20, questionsPerStudent: 4 }));
    expect(res.ok).toBe(true);
    const a = (await db.select().from(t.assessments).where(eq(t.assessments.id, "q")).get())!;
    expect(a.status).toBe("published");
    expect(await canTakeAssessment(db, stu("s1"), a)).toBe(true);
    expect(await canTakeAssessment(db, stu("s2"), a)).toBe(true);
    expect(await canTakeAssessment(db, stu("s3"), a)).toBe(false);
    expect((await studentAssessments(db, "s3", "c")).map((x) => x.id)).not.toContain("q");
  });
});

describe("taking a quiz", () => {
  it("gives each student their own paper with a deadline", async () => {
    const p1 = (await startPaper(db, stu("s1"), "q"))!;
    const p2 = (await startPaper(db, stu("s2"), "q"))!;
    expect(p1.questions).toHaveLength(4);
    expect(p1.deadlineAt!.getTime()).toBeLessThanOrEqual(Date.now() + 20 * 60_000 + 1000);
    // Reopening gives the same paper.
    expect((await startPaper(db, stu("s1"), "q"))!.questions.map((q) => q.id)).toEqual(p1.questions.map((q) => q.id));
    // Papers carry no answers.
    expect(JSON.stringify(p1.questions)).not.toMatch(/"answer"/);
    expect(await startPaper(db, stu("s3"), "q")).toBeNull();
    expect(p2.questions).toHaveLength(4);
  });

  it("scores only the student's own questions, once", async () => {
    const paper = (await startPaper(db, stu("s1"), "q"))!;
    const answers = Object.fromEntries(["q1", "q2", "q3", "q4", "q5", "q6"].map((id) => [id, "a"]));
    const attemptId = await submitAttempt(db, stu("s1"), "q", answers, []);
    const at = (await db.select().from(t.assessmentAttempts).where(eq(t.assessmentAttempts.id, attemptId)).get())!;
    expect([at.score, at.maxScore]).toEqual([4, 4]);
    expect(Object.keys(at.answers as object).sort()).toEqual(paper.questions.map((q) => q.id).sort());
    await expect(submitAttempt(db, stu("s1"), "q", answers, [])).rejects.toThrow(/already submitted/);
    expect(await startPaper(db, stu("s1"), "q")).toBeNull();
  });

  it("refuses a submission without a paper, or after time", async () => {
    await db.insert(t.students).values({ profileId: "adm" }).onConflictDoNothing();
    await expect(submitAttempt(db, stu("s3"), "q", {}, [])).rejects.toThrow();
    // s2's time is up.
    await db.update(t.assessmentPapers).set({ deadlineAt: new Date(Date.now() - 10 * 60_000) }).where(eq(t.assessmentPapers.studentId, "s2"));
    await expect(submitAttempt(db, stu("s2"), "q", {}, [])).rejects.toThrow(/Time is up/);
  });
});

describe("releasing results", () => {
  it("releases corrected sheets when the quiz has closed for everyone, confirmed or not", async () => {
    const at = (await db.select().from(t.assessmentAttempts).where(eq(t.assessmentAttempts.studentId, "s1")).get())!;
    await db.insert(t.attemptGrades).values({ attemptId: at.id, questionMarks: {}, finalScore: 4, finalMax: 4, gradedBy: null, publishedAt: null });
    const published = async () => (await db.select().from(t.attemptGrades).where(eq(t.attemptGrades.attemptId, at.id)).get())!.publishedAt;

    // AI-marked, quiz still open: nothing released.
    await releaseDueResults(db);
    expect(await published()).toBeNull();
    // Just closed, but a late submission can still come in: still nothing.
    await db.update(t.assessments).set({ closesAt: new Date(Date.now() - 1000) }).where(eq(t.assessments.id, "q"));
    await releaseDueResults(db);
    expect(await published()).toBeNull();
    // Closed for everyone: released as the AI marked it.
    await db.update(t.assessments).set({ closesAt: new Date(Date.now() - 2 * 60_000) }).where(eq(t.assessments.id, "q"));
    await releaseDueResults(db);
    expect(await published()).not.toBeNull();
  });

  it("releases early when the teacher asks", async () => {
    await db.update(t.assessments).set({ closesAt: new Date(Date.now() + HOUR) }).where(eq(t.assessments.id, "q"));
    await db.update(t.attemptGrades).set({ publishedAt: null });
    await db.update(t.assessments).set({ resultsReleasedAt: new Date() }).where(eq(t.assessments.id, "q"));
    await releaseDueResults(db, new Date(), "q");
    expect((await db.select().from(t.attemptGrades).get())!.publishedAt).not.toBeNull();
  });
});

describe("badges", () => {
  it("counts what needs the teacher", async () => {
    await db.update(t.attemptGrades).set({ gradedBy: null });
    await db.insert(t.doubts).values({ courseId: "c", studentId: "s1", question: "Why?", teacherId: "tch", status: "open" });
    const counts = await teacherNavCounts(db, "tch");
    expect(counts).toEqual({ "/teach/grading": 1, "/teach/doubts": 1, "/teach/students": 2 });
    await db.insert(t.aiDrafts).values({ courseId: "c", createdBy: "tch", tool: "notes", title: "Notes", content: {}, status: "draft" });
    expect((await courseTabCounts(db, "tch", "c")).notes).toBe(1);
  });

  it("counts what's new for a student, until they look", async () => {
    await db.update(t.assessments).set({ closesAt: new Date(Date.now() + HOUR), resultsReleasedAt: null }).where(eq(t.assessments.id, "q"));
    await db.insert(t.assessments).values({ id: "q2", courseId: "c", chapterId: "ch1", kind: "quiz", title: "Second quiz", createdBy: "tch" });
    await db.insert(t.assessmentQuestions).values({ id: "q2a", assessmentId: "q2", position: 0, type: "mcq", prompt: "Q?", options: [{ id: "a", label: "A" }, { id: "b", label: "B" }], answer: "a", marks: 1 });
    expect((await publishAssessmentTo(db, tch, "c", "q2", win(["b1"]))).ok).toBe(true);
    const d = (await db.select().from(t.doubts).get())!;
    await db.insert(t.doubtReplies).values({ doubtId: d.id, authorId: "tch", body: "Because." });
    expect(await studentNavCounts(db, "s1")).toEqual({ "/learn/assignments": 1, "/learn/doubts": 1 });
    await markSeen(db, "s1", "doubts", new Date(Date.now() + 1000));
    expect((await studentNavCounts(db, "s1"))["/learn/doubts"]).toBe(0);

    await db.insert(t.courseResources).values({ id: "r1", courseId: "c", title: "Elasticity notes", kind: "pdf", storageKey: "k", fileName: "n.pdf", contentType: "application/pdf", sizeBytes: 1, status: "ready", scope: "private", uploadedBy: "tch" });
    await db.insert(t.courseResourceShares).values({ resourceId: "r1", batchId: "b1", sharedBy: "tch" });
    expect((await newResourcesByCourse(db, "s1", ["c"])).get("c")).toBe(1);
    expect((await newResourcesByCourse(db, "s2", ["c"])).get("c")).toBeUndefined();
    await markSeen(db, "s1", "course:c", new Date(Date.now() + 1000));
    expect((await newResourcesByCourse(db, "s1", ["c"])).get("c")).toBeUndefined();
  });
});

describe("chapters and lessons from a textbook", () => {
  const CONTENTS = `Contents
Unit 1: Introduction to business management 2
1.1 What is a business? 4
1.2 Types of business entities 12
1.3 Business objectives 24
Unit 2: Human resource management 40
2.1 Introduction to human resource
management 42
2.2 Organizational structure 50
Unit 3: Finance and accounts 80
3.1 Introduction to nance 82
3.7 Cash ow 120
Chapter heading text in the body
1.1 What is a business?
`;

  it("reads a numbered contents page", () => {
    const o = parseContents(CONTENTS)!;
    expect(o.chapters.map((c) => c.title)).toEqual(["Introduction to business management", "Human resource management", "Finance and accounts"]);
    expect(o.chapters[0].lessons).toEqual(["What is a business?", "Types of business entities", "Business objectives"]);
    expect(o.chapters[1].lessons[0]).toBe("Introduction to human resource management");
    expect(o.chapters[2].lessons).toEqual(["Introduction to finance", "Cash flow"]);
  });

  it("gives up on text with no clear contents page", () => {
    expect(parseContents("Economics\nA story of markets\nprices go up 12")).toBeNull();
  });

  it("picks the latest edition and fixes broken words", () => {
    expect(editionYear("Business Management Course Companion (Oxford 2022)")).toBe(2022);
    expect(editionYear("Economics 2nd ed. 2014, reprinted 2020")).toBe(2020);
    expect(fixLigatures("Pro tability ratios")).toBe("Profitability ratios");
  });

  it("adds only missing chapters and lessons, and never removes any", async () => {
    const o = parseContents(CONTENTS)!;
    await db.insert(t.chapters).values({ id: "ch-bm1", courseId: "c", title: "introduction to Business Management", position: 5 });
    await db.insert(t.lessons).values({ chapterId: "ch-bm1", courseId: "c", title: "What is a business?", kind: "notes", position: 0 });
    const res = await saveOutline(db, "c", o, { resourceId: null, bookTitle: "BM 2022", method: "contents", ranBy: "adm" });
    expect(res).toEqual({ chaptersAdded: 2, lessonsAdded: 6 });
    const again = await saveOutline(db, "c", o, { resourceId: null, bookTitle: "BM 2022", method: "contents", ranBy: "adm" });
    expect(again).toEqual({ chaptersAdded: 0, lessonsAdded: 0 });
    expect((await db.select().from(t.chapters).where(eq(t.chapters.courseId, "c"))).map((c) => c.title)).toContain("Unit 1: Markets");
    expect(await db.select().from(t.outlineImports)).toHaveLength(2);
  });
});
