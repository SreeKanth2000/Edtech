import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/*
 * Question bank import: a question paper is split into questions, its mark
 * scheme (in either order) attaches official answers, a topic-wise MCQ file
 * keeps its printed answers, and a suggested MCQ answer is replaced when the
 * real mark scheme arrives.
 */

const { importFile, pendingFiles } = await import("@/lib/bank/import");

let db: Db;
let close: () => void;

async function file(id: string, fileName: string, pages: string[], extra: Partial<typeof t.courseResources.$inferInsert> = {}) {
  await db.insert(t.courseResources).values({
    id,
    courseId: "c1",
    title: fileName,
    kind: "pdf",
    fileName,
    contentType: "application/pdf",
    sizeBytes: 100,
    storageKey: `k/${id}`,
    status: "ready",
    programmeId: "igcse",
    boardId: "cie",
    subjectId: "economics",
    ...extra,
  });
  for (const [i, text] of pages.entries()) await db.insert(t.courseResourcePages).values({ resourceId: id, courseId: "c1", page: i + 1, text });
}

const questionsOf = (resourceId: string) =>
  db.select().from(t.paperQuestions).where(eq(t.paperQuestions.resourceId, resourceId)).orderBy(t.paperQuestions.position);

beforeAll(async () => {
  ({ db, close } = await freshDb());
  await db.insert(t.courses).values({ id: "c1", slug: "c1", title: "IGCSE Economics", subject: "Economics", status: "published", offeringId: "igcse-economics-cie" });
});
afterAll(() => close());

describe("question paper + mark scheme", () => {
  it("splits the paper, then the mark scheme attaches official answers", async () => {
    await file("qp", "0455_s23_qp_22.pdf", [
      "1 Coffee is grown in many developing economies.\n(a) Define opportunity cost. [2]\n(b) Explain two causes of inflation. [4]",
    ]);
    const r1 = await importFile(db, "qp");
    expect(r1).toMatchObject({ kind: "question_paper", questions: 2, answers: 0 });
    let qs = await questionsOf("qp");
    expect(qs.map((q) => [q.number, q.marks, q.answerStatus, q.paperKey, q.paper])).toEqual([
      ["1(a)", 2, "none", "0455_s23_22", "Paper 2"],
      ["1(b)", 4, "none", "0455_s23_22", "Paper 2"],
    ]);

    await file("ms", "0455_s23_ms_22.pdf", ["Question Answer Marks\n1(a) The next best alternative forgone. 2\n1(b) Demand-pull and cost-push (2 each). 4"]);
    const r2 = await importFile(db, "ms");
    expect(r2).toMatchObject({ kind: "mark_scheme", answers: 2 });
    qs = await questionsOf("qp");
    expect(qs.every((q) => q.answerStatus === "official" && q.answerResourceId === "ms")).toBe(true);
    expect(qs[0].answer).toContain("next best alternative");
  });

  it("finds a mark scheme that was uploaded first", async () => {
    await file("ms2", "0455_w22_ms_12.pdf", ["Question Answer Marks\n1 B 1\n2 D 1\n3 A 1"]);
    await file("qp2", "0455_w22_qp_12.pdf", [
      "1 Which is a merit good?\nA cigarettes\nB education\nC fast food\nD cars\n2 What is inflation?\nA falling prices\nB rising output\nC lower wages\nD rising prices",
    ]);
    // Re-read order from "Update question bank": papers before schemes.
    const order = await pendingFiles(db);
    expect(order.indexOf("qp2")).toBeLessThan(order.indexOf("ms2"));
    const r = await importFile(db, "qp2");
    expect(r.answers).toBe(2);
    const qs = await questionsOf("qp2");
    expect(qs.map((q) => [q.type, q.correct, q.answerStatus])).toEqual([
      ["mcq", 1, "official"],
      ["mcq", 3, "official"],
    ]);
  });
});

describe("topic-wise MCQs with a printed answer list", () => {
  it("keeps the printed answers and the topic", async () => {
    await file("tm", "Inflation topic MCQs.pdf", [
      "1 Inflation is a sustained rise in\nA the general price level\nB unemployment\nC exports\nD interest rates\n2 Which causes cost-push inflation?\nA lower taxes\nB higher wages\nC more imports\nD lower demand",
      "Answers\n1. A\n2. B\n3. C",
    ]);
    const r = await importFile(db, "tm");
    expect(r).toMatchObject({ kind: "topic_mcq", questions: 2, answers: 2 });
    const qs = await questionsOf("tm");
    expect(qs.map((q) => [q.correct, q.answerStatus])).toEqual([
      [0, "printed"],
      [1, "printed"],
    ]);
    expect(qs[0].topic).toMatch(/inflation/i);
  });
});

describe("suggested answers", () => {
  it("suggests from the notes, then the real mark scheme replaces it", async () => {
    await file("notes", "Inflation notes.pdf", [
      "Deflation is a fall in the general price level. Deflation can raise the real value of debt.",
      "Deflation happens when the general price level keeps falling.",
    ]);
    await importFile(db, "notes");
    await file("mcq", "0455_s24_qp_11.pdf", [
      "1 A persistent fall in the general price level is called\nA deflation\nB recession\nC devaluation\nD depreciation",
    ]);
    await importFile(db, "mcq");
    let [q] = await questionsOf("mcq");
    expect(q.answerStatus).toBe("suggested");
    expect(q.correct).toBe(0);

    await file("mcqms", "0455_s24_ms_11.pdf", ["Question Answer Marks\n1 A 1\n2 B 1\n3 C 1"]);
    await importFile(db, "mcqms");
    [q] = await questionsOf("mcq");
    expect(q.answerStatus).toBe("official");
  });

  it("written questions with no mark scheme have no answer yet", async () => {
    await file("lone", "0455_s21_qp_42.pdf", ["1 Many countries trade.\n(a) Explain one benefit of free trade. [4]"]);
    await importFile(db, "lone");
    const [q] = await questionsOf("lone");
    expect(q.answerStatus).toBe("none");
    expect(q.answer).toBeNull();
  });

  it("re-reading a file replaces its questions instead of adding more", async () => {
    await importFile(db, "lone");
    expect(await questionsOf("lone")).toHaveLength(1);
  });
});

describe("an Update question bank run", () => {
  it("runs each step once, even when the queue delivers it twice", async () => {
    const { runBankStep } = await import("@/lib/bank/run");
    const ids = ["x1", "x2", "x3"];
    const run = await db.insert(t.bankImports).values({ files: ids.length }).returning({ id: t.bankImports.id }).get();
    const rest = await runBankStep(db, run.id, ids);
    expect(rest).toEqual(["x3"]);
    // The same message again: nothing more is read and the run isn't split.
    expect(await runBankStep(db, run.id, ids)).toBeNull();
    expect(await runBankStep(db, run.id, rest!)).toEqual([]);
    const after = await db.select().from(t.bankImports).where(eq(t.bankImports.id, run.id)).get();
    expect(after).toMatchObject({ filesDone: 3, status: "done" });
    expect(await runBankStep(db, run.id, rest!)).toBeNull();
  });
});
