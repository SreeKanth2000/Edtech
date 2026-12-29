import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";
import { canModerateReviews, canReviewCourse } from "@/lib/permissions";
import { moderateReview, myCourseReviews, publicReviews, reviewsForAdmin, saveReview } from "@/lib/data/reviews";

/*
 * Course reviews: real reviews only.
 *   - a student reviews a course they're enrolled in after finishing 5 of its lessons (or all, if fewer)
 *   - nothing is public until an admin approves it; editing sends it back for approval
 *   - the public card shows the first name, the course, stars and badges earned in the app,
 *     and a picture only when the student opted in
 */

let db: Db;
let close: () => void;
const as = (id: string, role: t.Role) => ({ id, role });
const s1 = as("s1", "student");
const s2 = as("s2", "student");
const out = as("s3", "student"); // not enrolled
const teacher = as("tch", "teacher");
const admin = as("adm", "admin");

async function finish(studentId: string, lessonIds: string[]) {
  await db.insert(t.lessonProgress).values(lessonIds.map((lessonId) => ({ studentId, lessonId, completed: true })));
}

beforeAll(async () => {
  ({ db, close } = await freshDb());
  for (const [id, role, name] of [["s1", "student", "Asha Rao"], ["s2", "student", "Ben Ito"], ["s3", "student", "Cy"], ["tch", "teacher", "T"], ["adm", "admin", "A"]] as const) {
    await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
    await db.insert(t.profiles).values({ id, role, fullName: name, avatarUrl: id === "s1" ? "https://img.example.com/asha.png" : null });
    if (role === "student") await db.insert(t.students).values({ profileId: id });
    if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
  }
  await db.insert(t.courses).values([
    { id: "big", slug: "big", title: "IB Economics HL", subject: "Economics", status: "published" },
    { id: "small", slug: "small", title: "AP Microeconomics", subject: "Economics", status: "published" },
  ]);
  await db.insert(t.chapters).values([
    { id: "chb", courseId: "big", title: "Unit 1", position: 0 },
    { id: "chs", courseId: "small", title: "Unit 1", position: 0 },
  ]);
  const lesson = (id: string, courseId: string, chapterId: string, position: number) => ({ id, courseId, chapterId, title: id, kind: "video" as const, position });
  await db.insert(t.lessons).values([...Array.from({ length: 8 }, (_, i) => lesson(`b${i}`, "big", "chb", i)), ...Array.from({ length: 3 }, (_, i) => lesson(`s${i}`, "small", "chs", i))]);
  await db.insert(t.enrolments).values([
    { studentId: "s1", courseId: "big", source: "free" },
    { studentId: "s1", courseId: "small", source: "free" },
    { studentId: "s2", courseId: "big", source: "free" },
  ]);
});
afterAll(() => close?.());

describe("who can review", () => {
  it("an enrolled student after 5 lessons, or every lesson of a shorter course; nobody else", async () => {
    await finish("s1", ["b0", "b1", "b2", "b3"]);
    expect(await canReviewCourse(db, s1, "big")).toBe(false); // 4 of 8
    const mine = await myCourseReviews(db, "s1");
    expect(mine.find((r) => r.courseId === "big")).toMatchObject({ done: 4, total: 8, toGo: 1, review: null });
    expect((await saveReview(db, s1, { courseId: "big", rating: 5, body: "Great teacher and notes.", showPhoto: true })).ok).toBe(false);

    await finish("s1", ["b4", "s0", "s1", "s2"]);
    expect(await canReviewCourse(db, s1, "big")).toBe(true); // 5 of 8
    expect(await canReviewCourse(db, s1, "small")).toBe(true); // all 3 of 3
    expect(await canReviewCourse(db, out, "big")).toBe(false); // not enrolled
    expect(await canReviewCourse(db, teacher, "big")).toBe(false);
    expect(canModerateReviews(admin)).toBe(true);
    expect(canModerateReviews(teacher)).toBe(false);
  });

  it("checks the stars and the text", async () => {
    expect(await saveReview(db, s1, { courseId: "big", rating: 0, body: "Fine course overall.", showPhoto: false })).toMatchObject({ ok: false });
    expect(await saveReview(db, s1, { courseId: "big", rating: 4, body: "ok", showPhoto: false })).toMatchObject({ ok: false });
    expect(await saveReview(db, s1, { courseId: "big", rating: 4, body: "x".repeat(501), showPhoto: false })).toMatchObject({ ok: false });
  });
});

describe("approval and the public card", () => {
  it("stays private until an admin approves it; only admins can", async () => {
    expect(await saveReview(db, s1, { courseId: "big", rating: 5, body: "  The doubts were answered   so fast. ", showPhoto: true })).toEqual({ ok: true });
    expect(await publicReviews(db)).toEqual([]);
    const [waiting] = await reviewsForAdmin(db, admin, "pending");
    expect(waiting).toMatchObject({ studentName: "Asha Rao", rating: 5, body: "The doubts were answered so fast." });
    expect(await reviewsForAdmin(db, teacher, "pending")).toEqual([]);
    expect((await moderateReview(db, teacher, waiting.id, true)).ok).toBe(false);
    expect(await moderateReview(db, admin, waiting.id, true)).toEqual({ ok: true });

    const [card] = await publicReviews(db);
    expect(card).toMatchObject({ firstName: "Asha", rating: 5, courseLabel: "IB Economics HL", badges: ["IB Economics HL"], photoUrl: "https://img.example.com/asha.png" });
    expect(JSON.stringify(card)).not.toContain("Rao");
  });

  it("editing a review sends it back for approval", async () => {
    await saveReview(db, s1, { courseId: "big", rating: 4, body: "Still great, a few lessons were long.", showPhoto: false });
    expect(await publicReviews(db)).toEqual([]);
    const [again] = await reviewsForAdmin(db, admin, "pending");
    await moderateReview(db, admin, again.id, true);
    expect((await publicReviews(db))[0]).toMatchObject({ rating: 4, photoUrl: null }); // no longer opted in
  });

  it("shows Top scorer and Brain Arena champion only when earned", async () => {
    await db.insert(t.assessments).values({ id: "q", courseId: "big", chapterId: "chb", kind: "quiz", title: "Quiz", createdBy: "tch" });
    await db.insert(t.assessments).values({ id: "q2", courseId: "big", chapterId: "chb", kind: "test", title: "Test", createdBy: "tch" });
    await db.insert(t.assessmentAttempts).values([
      { id: "a1", assessmentId: "q", studentId: "s1", answers: {}, score: 9, maxScore: 10 },
      { id: "a2", assessmentId: "q2", studentId: "s1", answers: {}, score: 18, maxScore: 20 },
    ]);
    await db.insert(t.attemptGrades).values([
      { attemptId: "a1", finalScore: 9, finalMax: 10, publishedAt: new Date() },
      { attemptId: "a2", finalScore: 18, finalMax: 20, publishedAt: null }, // not released: doesn't count
    ]);
    expect((await publicReviews(db))[0].badges).toEqual(["IB Economics HL"]); // one released result isn't enough
    await db.update(t.attemptGrades).set({ publishedAt: new Date() });
    await db.insert(t.arenaPlayers).values({ profileId: "s1", gamerTag: "asha", multiWins: 10 });
    expect((await publicReviews(db))[0].badges).toEqual(["IB Economics HL", "Top scorer", "Brain Arena champion"]);
  });
});
