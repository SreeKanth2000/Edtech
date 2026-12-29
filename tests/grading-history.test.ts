import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";
import { gradingHistory } from "@/lib/data/grading-history";

/*
 * The Grading queue's History tab: only what this teacher has confirmed, only their own batches'
 * students, with the AI mark beside the final one and the release state, and every filter working.
 */

let db: Db;
let close: () => void;
const DAY = 86_400_000;
const now = Date.now();

beforeAll(async () => {
  ({ db, close } = await freshDb());
  for (const [id, role] of [["tch", "teacher"], ["tch2", "teacher"], ["s1", "student"], ["s2", "student"], ["s3", "student"]] as const) {
    await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
    await db.insert(t.profiles).values({ id, role, fullName: id.toUpperCase() });
    if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
    if (role === "student") await db.insert(t.students).values({ profileId: id });
  }
  await db.insert(t.courses).values({ id: "c", slug: "c", title: "IB Economics", subject: "Economics", status: "published" });
  await db.insert(t.courseTeachers).values([{ courseId: "c", teacherId: "tch" }, { courseId: "c", teacherId: "tch2" }]);
  await db.insert(t.batches).values([
    { id: "b1", courseId: "c", name: "IB Economics – Batch 1", teacherId: "tch" },
    { id: "b2", courseId: "c", name: "IB Economics – Batch 2", teacherId: "tch2" },
  ]);
  await db.insert(t.enrolments).values([
    { studentId: "s1", courseId: "c", source: "free", batchId: "b1" },
    { studentId: "s2", courseId: "c", source: "free", batchId: "b1" },
    { studentId: "s3", courseId: "c", source: "free", batchId: "b2" },
  ]);
  await db.insert(t.chapters).values({ id: "ch", courseId: "c", title: "Unit 1", position: 0 });
  await db.insert(t.lessons).values({ id: "l", chapterId: "ch", courseId: "c", title: "Elasticity essay", kind: "assignment", position: 0 });
  await db.insert(t.assignments).values({ id: "as", lessonId: "l", instructions: "Write 300 words.", maxMarks: 10 });
  await db.insert(t.assessments).values({ id: "q", courseId: "c", chapterId: "ch", kind: "test", title: "Elasticity test", createdBy: "tch" });

  const attempt = (id: string, studentId: string) => ({ id, assessmentId: "q", studentId, answers: {}, score: 0, maxScore: 2 });
  await db.insert(t.assessmentAttempts).values([attempt("a1", "s1"), attempt("a2", "s2"), attempt("a3", "s3")]);
  // s1: AI gave 3, the teacher changed it to 5 and confirmed it 3 days ago; sheet released.
  await db.insert(t.attemptAiReviews).values({ attemptId: "a1", status: "done", marks: { w1: { marks: 3, comment: null } } });
  await db.insert(t.attemptGrades).values({ attemptId: "a1", finalScore: 5, finalMax: 6, gradedBy: "tch", gradedAt: new Date(now - 3 * DAY), publishedAt: new Date(now - 2 * DAY) });
  // s2: AI-marked, not confirmed yet: still pending, so not in History.
  await db.insert(t.attemptGrades).values({ attemptId: "a2", finalScore: 4, finalMax: 6, gradedBy: null });
  // s3: another teacher's batch.
  await db.insert(t.attemptGrades).values({ attemptId: "a3", finalScore: 6, finalMax: 6, gradedBy: "tch2" });
  // s2's assignment, graded today.
  await db.insert(t.submissions).values({ id: "sub", assignmentId: "as", studentId: "s2", filePath: "x", marks: 8, feedback: "Clear.", gradedBy: "tch", gradedAt: new Date(now) });
});

afterAll(() => close?.());

describe("grading history", () => {
  it("lists only what this teacher confirmed, for their own batches, newest first", async () => {
    const rows = await gradingHistory(db, "tch");
    expect(rows.map((r) => r.id)).toEqual(["sub", "a1"]);
    expect(rows[1]).toMatchObject({ studentName: "S1", batchName: "IB Economics – Batch 1", itemType: "Test", score: 5, max: 6, aiScore: 3, overridden: true, released: true });
    expect(rows[0]).toMatchObject({ itemType: "Assignment", itemTitle: "Assignment: Elasticity essay", score: 8, released: true });
    expect((await gradingHistory(db, "tch2")).map((r) => r.id)).toEqual(["a3"]);
  });

  it("filters by course, batch, item, student and date", async () => {
    expect((await gradingHistory(db, "tch", { item: "q" })).map((r) => r.id)).toEqual(["a1"]);
    expect((await gradingHistory(db, "tch", { student: "s2" })).map((r) => r.id)).toEqual(["sub"]);
    expect((await gradingHistory(db, "tch", { batch: "b2" })).map((r) => r.id)).toEqual([]);
    expect((await gradingHistory(db, "tch", { from: new Date(now - DAY) })).map((r) => r.id)).toEqual(["sub"]);
    expect((await gradingHistory(db, "tch", { to: new Date(now - DAY) })).map((r) => r.id)).toEqual(["a1"]);
    expect(await gradingHistory(db, "tch", { course: "other" })).toEqual([]);
  });
});
