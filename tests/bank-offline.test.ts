import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/*
 * No-AI mode: the course tools build from the course's files and the question
 * bank (AI_GENERATION off), and the Paper maker only reaches the bank for the
 * subjects a teacher teaches, never another teacher's private files, and only
 * saves to the teacher's own batches.
 */

let db: Db;
let close: () => void;
const current = { id: "tch", role: "teacher" as t.Role };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => current, requireRole: async () => current }));
vi.mock("@/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db")>()), getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/ai", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/ai")>()), isAiConfigured: () => false }));

const { definitions, headingOf, offlineTool, sentences } = await import("@/lib/bank/offline");
const { findCandidates } = await import("@/lib/bank/select");
const { findQuestions, savePaper, swapQuestion } = await import("@/app/teach/courses/[courseId]/quizzes/maker/actions");
const { runAssistant } = await import("@/app/teach/courses/[courseId]/assistant/actions");
const { isAiGeneration } = await import("@/lib/ai-mode");

const NOTES = `Inflation
Inflation is a sustained rise in the general price level over time. It reduces the purchasing power of money.
Cost-push inflation: a rise in prices caused by higher costs of production such as wages.
Demand-pull inflation is defined as inflation caused by aggregate demand growing faster than supply.`;

async function person(id: string, role: t.Role) {
  await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
  await db.insert(t.profiles).values({ id, role, fullName: id.toUpperCase() });
  if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
}

let n = 0;
async function file(courseId: string, title: string, pages: string[], extra: Partial<typeof t.courseResources.$inferInsert> = {}) {
  const id = `r${++n}`;
  await db.insert(t.courseResources).values({
    id, courseId, title, kind: "pdf", fileName: title, contentType: "application/pdf", sizeBytes: 1, storageKey: `k/${id}`, status: "ready",
    programmeId: "igcse", boardId: "cie", subjectId: "economics", ...extra,
  });
  for (const [i, text] of pages.entries()) await db.insert(t.courseResourcePages).values({ resourceId: id, courseId, page: i + 1, text });
  return id;
}

async function question(resourceId: string, extra: Partial<typeof t.paperQuestions.$inferInsert> = {}) {
  await db.insert(t.paperQuestions).values({
    resourceId, programmeId: "igcse", boardId: "cie", subjectId: "economics", number: String(++n), position: n,
    topic: "Inflation and deflation", marks: 1, type: "mcq", prompt: `Which describes inflation ${n}?`,
    options: ["A rise in the price level", "A fall in output", "A rise in exports", "A fall in taxes"], correct: 0, answerStatus: "official",
    explanation: "Inflation is a rise in the general price level.", page: 1, ...extra,
  });
}

beforeAll(async () => {
  ({ db, close } = await freshDb());
  await person("tch", "teacher");
  await person("other", "teacher");
  await db.insert(t.courses).values({ id: "c", slug: "c", title: "IGCSE Economics", subject: "Economics", status: "published", offeringId: "igcse-economics-cie" });
  await db.insert(t.courseTeachers).values([{ courseId: "c", teacherId: "tch" }, { courseId: "c", teacherId: "other" }]);
  await db.insert(t.chapters).values({ id: "ch", courseId: "c", title: "Unit 4: Inflation", position: 0 });
  await db.insert(t.batches).values([
    { id: "mine", courseId: "c", teacherId: "tch", number: 1, name: "IGCSE Economics – Batch 1" },
    { id: "theirs", courseId: "c", teacherId: "other", number: 2, name: "IGCSE Economics – Batch 2" },
  ]);
  await file("c", "Inflation notes.pdf", [NOTES]);
  const paper = await file("c", "0455_s23_qp_12.pdf", ["…"], { paperKind: "mcq_paper" });
  for (let i = 0; i < 6; i++) await question(paper);
  await question(paper, { type: "long", marks: 8, options: [], correct: null, prompt: "Discuss whether inflation is always harmful.", answer: "Up to 8 marks…", explanation: null });
  // Another teacher's private past paper: never in this teacher's bank.
  const priv = await file("c", "Private paper.pdf", ["…"], { scope: "private", uploadedBy: "other", paperKind: "question_paper" });
  await question(priv, { prompt: "PRIVATE question on inflation" });
});
afterAll(() => close());

describe("reading notes without AI", () => {
  it("finds definitions, headings and sentences", () => {
    const d = definitions(NOTES);
    expect(d.map((x) => x.term)).toEqual(expect.arrayContaining(["Cost-push inflation", "Inflation", "Demand-pull inflation"]));
    expect(headingOf(NOTES)).toBe("Inflation");
    expect(sentences(NOTES)[0]).toMatch(/^Inflation is a sustained rise/);
  });
});

const passage = { resourceId: "r1", title: "Inflation notes.pdf", kind: "pdf", page: 1, pageLabel: "page 1", text: NOTES, scope: "library" as const };
const bank = { subjectId: "economics", programmeId: "igcse", boardId: "cie", level: null, paper: null, viewerId: "tch" };

describe("course tools without AI", () => {
  it("is off unless AI_GENERATION=true", () => {
    expect(isAiGeneration()).toBe(false);
  });
  it("Ask shows matching passages with file and page", async () => {
    const r = await offlineTool(db, { tool: "ask", question: "What is cost-push inflation?", topic: "", count: 5, minutes: 60, passages: [passage], bank, paper: null });
    expect(r?.content.tool).toBe("ask");
    if (r?.content.tool !== "ask") return;
    expect(r.content.covered).toBe(true);
    expect(r.content.answer[0].text).toMatch(/cost/i);
    expect(r.sources[r.content.answer[0].sources[0]]).toMatchObject({ title: "Inflation notes.pdf", page: 1 });
  });
  it("flashcards come from definitions, then MCQ reasons", async () => {
    const r = await offlineTool(db, { tool: "flashcards", question: "", topic: "inflation", count: 5, minutes: 60, passages: [passage], bank, paper: null });
    if (r?.content.tool !== "flashcards") throw new Error("no cards");
    expect(r.content.cards.length).toBe(5);
    expect(r.content.cards.some((c) => /Which describes inflation/.test(c.front))).toBe(true);
    expect(r.content.cards.every((c) => c.sources.length === 1)).toBe(true);
  });
  it("quizzes come from the bank, with each question's file", async () => {
    const r = await offlineTool(db, { tool: "quiz", question: "", topic: "inflation", count: 4, minutes: 60, passages: [], bank, paper: null });
    if (r?.content.tool !== "quiz") throw new Error("no quiz");
    expect(r.content.questions).toHaveLength(4);
    expect(r.content.questions.some((q) => /PRIVATE/.test(q.prompt))).toBe(false);
    expect(r.sources[0].title).toMatch(/0455/);
  });
  it("lesson plans fill the template and add up to the lesson length", async () => {
    const r = await offlineTool(db, { tool: "lesson_plan", question: "", topic: "inflation", count: 5, minutes: 60, passages: [passage], bank, paper: null });
    if (r?.content.tool !== "lesson_plan") throw new Error("no plan");
    expect(r.content.activities.map((a) => a.title)).toEqual(["Starter: quick recall", "Main teaching", "Guided practice", "Independent practice", "Plenary"]);
    expect(r.content.activities.reduce((s, a) => s + a.minutes, 0)).toBe(60);
  });
  it("notes and slides arrange the matching sections", async () => {
    const notes = await offlineTool(db, { tool: "notes", question: "", topic: "inflation", count: 3, minutes: 60, passages: [passage], bank, paper: null });
    expect(notes?.content.tool === "notes" && notes.content.sections[0].heading).toBe("Inflation");
    const slides = await offlineTool(db, { tool: "slides", question: "", topic: "inflation", count: 3, minutes: 60, passages: [passage], bank, paper: null });
    expect(slides?.content.tool === "slides" && slides.content.slides.length).toBe(2);
  });
  it("says so when nothing matches", async () => {
    expect(await offlineTool(db, { tool: "notes", question: "", topic: "x", count: 3, minutes: 60, passages: [], bank, paper: null })).toBeNull();
  });
  it("runAssistant builds a draft without AI and logs no AI usage", async () => {
    const r = await runAssistant("c", { tool: "flashcards", question: "", chapterId: null, topic: "inflation", difficulty: "mixed", count: 4, level: "", minutes: 60, paperIndex: null });
    expect(r.ok).toBe(true);
    expect(await db.select().from(t.aiUsage)).toHaveLength(0);
  });
});

describe("Paper maker access", () => {
  it("never takes another teacher's private paper", async () => {
    const all = await findCandidates(db, { ...bank, topic: "inflation", kind: "any", count: null, totalMarks: null, marksEach: null }, [], 100);
    expect(all.some((q) => /PRIVATE/.test(q.prompt))).toBe(false);
    const theirs = await findCandidates(db, { ...bank, viewerId: "other", topic: "inflation", kind: "any", count: null, totalMarks: null, marksEach: null }, [], 100);
    expect(theirs.some((q) => /PRIVATE/.test(q.prompt))).toBe(true);
  });
  it("only for subjects the teacher teaches", async () => {
    const base = { programmeId: null, boardId: null, level: null, paper: null, topic: null, kind: "any" as const, count: 3, totalMarks: null, marksEach: null };
    const ok = await findQuestions("c", { ...base, subjectId: null }, []);
    expect(ok.ok && ok.items.length).toBe(3);
    const no = await findQuestions("c", { ...base, subjectId: "accounting" }, []);
    expect(no.ok).toBe(false);
  });
  it("swaps like for like", async () => {
    const base = { subjectId: null, programmeId: null, boardId: null, level: null, paper: null, topic: null, kind: "any" as const, count: 1, totalMarks: null, marksEach: null };
    const r = await findQuestions("c", { ...base, kind: "mcq" }, []);
    if (!r.ok) throw new Error(r.error);
    const s = await swapQuestion("c", base, r.items[0], r.items.map((q) => q.id));
    expect(s.ok && s.item?.type).toBe("mcq");
    expect(s.ok && s.item?.id).not.toBe(r.items[0].id);
  });
  it("saves to Quizzes, only for the teacher's own batch", async () => {
    const r = await findQuestions("c", { subjectId: null, programmeId: null, boardId: null, level: null, paper: null, topic: null, kind: "any", count: 3, totalMarks: null, marksEach: null }, []);
    if (!r.ok) throw new Error(r.error);
    const items = r.items.map((q) => ({ bankId: q.id, prompt: q.prompt, options: q.options, correct: q.correct, answer: q.answer, explanation: q.explanation, marks: q.marks, type: q.type }));
    const bad = await savePaper("c", { title: "T", kind: "test", chapterId: "ch", batchId: "theirs", publish: true, items });
    expect(bad.ok).toBe(false);
    const good = await savePaper("c", { title: "IGCSE Economics – Inflation test", kind: "test", chapterId: "ch", batchId: "mine", publish: true, items });
    if (!good.ok) throw new Error(good.error);
    const a = await db.select().from(t.assessments).where(eq(t.assessments.id, good.assessmentId)).get();
    expect([a?.kind, a?.status, a?.batchId]).toEqual(["test", "published", "mine"]);
    expect(await db.select().from(t.assessmentQuestions).where(eq(t.assessmentQuestions.assessmentId, good.assessmentId))).toHaveLength(3);
  });
});
