import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import * as p from "@/lib/permissions";
import type { Actor } from "@/lib/permissions";
import { freshDb } from "./helpers/db";

/**
 * Proves every rule in src/lib/permissions.ts (the replacement for Supabase RLS).
 * Cast: an admin; teacher T1 teaches course C1, T2 teaches C2; student S1 is
 * enrolled in C1 (in T1's batch "C1 – Batch 1"), S2 in C2 (T2's batch), S3's C1
 * enrolment has expired, S4 is enrolled in nothing. D is a draft course nobody
 * teaches. A teacher's students are the students in their own batches.
 */
let db: Db;
let close: () => void;

const admin: Actor = { id: "admin", role: "admin" };
const T1: Actor = { id: "t1", role: "teacher" };
const T2: Actor = { id: "t2", role: "teacher" };
const S1: Actor = { id: "s1", role: "student" };
const S2: Actor = { id: "s2", role: "student" };
const S3: Actor = { id: "s3", role: "student" };
const S4: Actor = { id: "s4", role: "student" };
const anon: Actor = null;

const C1 = { id: "c1", status: "published" };
const C2 = { id: "c2", status: "published" };
const D = { id: "d", status: "draft" };

beforeAll(async () => {
  ({ db, close } = await freshDb());
  const people: [string, t.Role][] = [
    ["admin", "admin"],
    ["t1", "teacher"],
    ["t2", "teacher"],
    ["s1", "student"],
    ["s2", "student"],
    ["s3", "student"],
    ["s4", "student"],
  ];
  for (const [id, role] of people) {
    await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
    await db.insert(t.profiles).values({ id, role });
    if (role === "student") await db.insert(t.students).values({ profileId: id });
    if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
  }
  for (const c of [C1, C2, D])
    await db.insert(t.courses).values({ id: c.id, slug: `course-${c.id}`, title: c.id, subject: "Economics", status: c.status as "published" });
  await db.insert(t.courseTeachers).values([
    { courseId: "c1", teacherId: "t1" },
    { courseId: "c2", teacherId: "t2" },
  ]);
  await db.insert(t.batches).values([
    { id: "b1", courseId: "c1", name: "C1 – Batch 1", number: 1, teacherId: "t1" },
    { id: "b2", courseId: "c2", name: "Main", teacherId: "t2" },
  ]);
  await db.insert(t.enrolments).values([
    { studentId: "s1", courseId: "c1", source: "admin", batchId: "b1" },
    { studentId: "s2", courseId: "c2", source: "admin", batchId: "b2" },
    { studentId: "s3", courseId: "c1", source: "admin", expiresAt: new Date(Date.now() - 86_400_000) },
  ]);
  await db.insert(t.chapters).values([
    { id: "ch1", courseId: "c1", title: "Ch 1" },
    { id: "chd", courseId: "d", title: "Draft ch" },
  ]);
  await db.insert(t.assessments).values([
    { id: "a-open", courseId: "c1", chapterId: "ch1", kind: "test", title: "Open", status: "published" },
    { id: "a-draft", courseId: "c1", chapterId: "ch1", kind: "test", title: "Draft", status: "draft" },
    { id: "a-batch", courseId: "c1", chapterId: "ch1", kind: "test", title: "Batch only", status: "published", batchId: "b1" },
  ]);
  await db.insert(t.assessmentAttempts).values({ id: "att1", assessmentId: "a-open", studentId: "s1", answers: {}, score: 0, maxScore: 1 });
});
afterAll(() => close());

const A = (id: string, status = "published", batchId: string | null = null) => ({ id, courseId: "c1", status, batchId });

describe("roles and teaching", () => {
  it("knows admins and staff", () => {
    expect(p.isAdmin(admin)).toBe(true);
    expect(p.isAdmin(T1)).toBe(false);
    expect(p.isStaff(T1)).toBe(true);
    expect(p.isStaff(S1)).toBe(false);
    expect(p.isStaff(anon)).toBe(false);
  });
  it("teachers manage only the courses they are assigned", async () => {
    expect(await p.teaches(db, T1, "c1")).toBe(true);
    expect(await p.teaches(db, T1, "c2")).toBe(false);
    expect(await p.canManageCourse(db, T2, "c1")).toBe(false);
    expect(await p.canManageCourse(db, admin, "c2")).toBe(true);
    expect(await p.canManageCourse(db, S1, "c1")).toBe(false);
  });
  it("only admins change roles, create, delete courses or assign teachers", () => {
    for (const fn of [p.canChangeRole, p.canCreateCourse, p.canDeleteCourse, p.canAssignTeachers, p.canManageCoupons, p.canManageLibrary]) {
      expect(fn(admin)).toBe(true);
      expect(fn(T1)).toBe(false);
      expect(fn(S1)).toBe(false);
      expect(fn(anon)).toBe(false);
    }
  });
});

describe("enrolment", () => {
  it("counts only live enrolments", async () => {
    expect(await p.isEnrolled(db, S1, "c1")).toBe(true);
    expect(await p.isEnrolled(db, S3, "c1")).toBe(false); // expired
    expect(await p.isEnrolled(db, S1, "c2")).toBe(false);
    expect(await p.isEnrolled(db, anon, "c1")).toBe(false);
  });
  it("enrolments are visible to the student, the course's teachers and admins", async () => {
    const e = { studentId: "s1", courseId: "c1" };
    expect(await p.canReadEnrolment(db, S1, e)).toBe(true);
    expect(await p.canReadEnrolment(db, T1, e)).toBe(true);
    expect(await p.canReadEnrolment(db, admin, e)).toBe(true);
    expect(await p.canReadEnrolment(db, S2, e)).toBe(false);
    expect(await p.canReadEnrolment(db, T2, e)).toBe(false);
  });
});

describe("students' personal data", () => {
  it("students see only their own data", async () => {
    expect(await p.canViewStudent(db, S1, "s1")).toBe(true);
    expect(await p.canViewStudent(db, S1, "s2")).toBe(false);
    expect(await p.canReadPersonalDetails(db, S2, "s1")).toBe(false);
  });
  it("teachers see only students in courses they teach", async () => {
    expect(await p.canViewStudent(db, T1, "s1")).toBe(true);
    expect(await p.canViewStudent(db, T1, "s2")).toBe(false);
    expect(await p.canViewStudent(db, T2, "s1")).toBe(false);
    expect(await p.canViewStudent(db, T1, "s4")).toBe(false);
  });
  it("admins see everyone; signed-out visitors see no one", async () => {
    expect(await p.canViewStudent(db, admin, "s4")).toBe(true);
    expect(await p.canViewStudent(db, anon, "s1")).toBe(false);
  });
  it("teacher profiles are public (names on course pages), student profiles are not", async () => {
    expect(await p.canReadProfile(db, anon, "t1")).toBe(true);
    expect(await p.canReadProfile(db, anon, "s1")).toBe(false);
    expect(await p.canReadProfile(db, S2, "s1")).toBe(false);
  });
  it("only the person or an admin edits a profile", () => {
    expect(p.canEditProfile(S1, "s1")).toBe(true);
    expect(p.canEditProfile(S1, "s2")).toBe(false);
    expect(p.canEditProfile(T1, "s1")).toBe(false);
    expect(p.canEditProfile(admin, "s1")).toBe(true);
    expect(p.canEditProfile(anon, "s1")).toBe(false);
  });
  it("students write only their own progress", () => {
    expect(p.canWriteOwnProgress(S1, "s1")).toBe(true);
    expect(p.canWriteOwnProgress(S1, "s2")).toBe(false);
    expect(p.canWriteOwnProgress(T1, "t1")).toBe(false);
  });
});

describe("courses and lessons", () => {
  it("published courses are public; drafts only for their staff (and students enrolled in them)", async () => {
    expect(await p.canReadCourse(db, anon, C1)).toBe(true);
    expect(await p.canReadCourse(db, S1, D)).toBe(false);
    expect(await p.canReadCourse(db, T1, D)).toBe(false);
    expect(await p.canReadCourse(db, admin, D)).toBe(true);
  });
  it("lessons need an enrolment, except free previews of published courses", async () => {
    const paid = { courseId: "c1", isFreePreview: false };
    const free = { courseId: "c1", isFreePreview: true };
    const draftFree = { courseId: "d", isFreePreview: true };
    expect(await p.canReadLesson(db, S1, paid)).toBe(true);
    expect(await p.canReadLesson(db, S2, paid)).toBe(false);
    expect(await p.canReadLesson(db, S3, paid)).toBe(false); // expired
    expect(await p.canReadLesson(db, anon, free)).toBe(true);
    expect(await p.canReadLesson(db, anon, draftFree)).toBe(false);
    expect(await p.canReadLesson(db, T1, paid)).toBe(true);
    expect(await p.canReadLesson(db, T2, paid)).toBe(false);
  });
  it("only a course's teachers and admins edit it", async () => {
    expect(await p.canEditCourse(db, T1, "c1")).toBe(true);
    expect(await p.canEditCourse(db, T2, "c1")).toBe(false);
    expect(await p.canEditCourse(db, S1, "c1")).toBe(false);
  });
});

describe("assessments and answer keys", () => {
  it("students take only published assessments of courses they're enrolled in", async () => {
    expect(await p.canTakeAssessment(db, S1, A("a-open"))).toBe(true);
    expect(await p.canTakeAssessment(db, S1, A("a-draft", "draft"))).toBe(false);
    expect(await p.canTakeAssessment(db, S2, A("a-open"))).toBe(false);
    expect(await p.canTakeAssessment(db, S3, A("a-open"))).toBe(false);
  });
  it("batch assessments are for that batch only", async () => {
    expect(await p.canTakeAssessment(db, S1, A("a-batch", "published", "b1"))).toBe(true);
    await db.insert(t.enrolments).values({ studentId: "s4", courseId: "c1", source: "admin" });
    expect(await p.canTakeAssessment(db, S4, A("a-batch", "published", "b1"))).toBe(false);
    expect(await p.canTakeAssessment(db, S4, A("a-open"))).toBe(true);
  });
  it("quiz answers are never shown to a student before results are published", async () => {
    const x = { id: "a-open", courseId: "c1" };
    expect(await p.canSeeAnswerKey(db, S1, x)).toBe(false); // attempted, not published
    await db.insert(t.attemptGrades).values({ attemptId: "att1", finalScore: 1, finalMax: 1 });
    expect(await p.canSeeAnswerKey(db, S1, x)).toBe(false); // graded, still not published
    expect(await p.canSeeAnswerKey(db, T1, x)).toBe(true);
    expect(await p.canSeeAnswerKey(db, T2, x)).toBe(false);
  });
  it("the student paper never carries the answer or explanation", () => {
    const q = { id: "q", position: 0, type: "mcq", prompt: "?", options: [], marks: 1, answer: "a", explanation: "because" };
    const paper = p.toPaperQuestion(q);
    expect(paper).not.toHaveProperty("answer");
    expect(paper).not.toHaveProperty("explanation");
  });
  it("a student reads their own overall mark at once, nobody else's", async () => {
    const g = { studentId: "s1", courseId: "c1" };
    expect(await p.canReadGrade(db, S1, g)).toBe(true);
    expect(await p.canReadGrade(db, T1, g)).toBe(true);
    expect(await p.canReadGrade(db, S2, g)).toBe(false);
    expect(await p.canReadGrade(db, T2, g)).toBe(false);
  });
  it("the corrected sheet: the student only after release, their teacher any time", async () => {
    const x = { id: "a-batch", courseId: "c1", closesAt: null, resultsReleasedAt: null };
    await db.insert(t.assessmentAttempts).values({ id: "att-b", assessmentId: "a-batch", studentId: "s1", answers: {}, score: 0, maxScore: 1 });
    await db.insert(t.assessmentBatches).values({ assessmentId: "a-batch", batchId: "b1" });
    expect(await p.canSeeCorrectedSheet(db, S1, x, "s1")).toBe(false);
    expect(await p.canSeeCorrectedSheet(db, T1, x, "s1")).toBe(true);
    expect(await p.canSeeCorrectedSheet(db, T2, x, "s1")).toBe(false);
    expect(await p.canReleaseSheet(db, T1, { courseId: "c1", batchId: "b1" })).toBe(true);
    expect(await p.canReleaseSheet(db, T2, { courseId: "c1", batchId: "b1" })).toBe(false);
    const { eq } = await import("drizzle-orm");
    await db.update(t.assessmentBatches).set({ releasedAt: new Date() }).where(eq(t.assessmentBatches.assessmentId, "a-batch"));
    expect(await p.canSeeCorrectedSheet(db, S1, x, "s1")).toBe(true);
    expect(await p.canSeeCorrectedSheet(db, S2, x, "s1")).toBe(false);
    // Closed for everyone (past the submit grace) releases it too.
    const closed = { ...x, id: "a-open", closesAt: new Date(Date.now() - 5 * 60_000) };
    expect(await p.canSeeCorrectedSheet(db, S1, closed, "s1")).toBe(true);
  });
  it("the full answer key stays with staff even after results are published", async () => {
    const { eq } = await import("drizzle-orm");
    await db.update(t.attemptGrades).set({ publishedAt: new Date() }).where(eq(t.attemptGrades.attemptId, "att1"));
    expect(await p.resultsPublished(db, S1, "a-open")).toBe(true);
    expect(await p.canSeeAnswerKey(db, S1, { id: "a-open", courseId: "c1" })).toBe(false);
    expect(await p.canSeeAnswerKey(db, T1, { id: "a-open", courseId: "c1" })).toBe(true);
    expect(await p.resultsPublished(db, S2, "a-open")).toBe(false);
  });
  it("attempts are visible to the student and the course's staff only", async () => {
    const att = { studentId: "s1", courseId: "c1" };
    expect(await p.canReadAttempt(db, S1, att)).toBe(true);
    expect(await p.canReadAttempt(db, T1, att)).toBe(true);
    expect(await p.canReadAttempt(db, S2, att)).toBe(false);
    expect(await p.canReadAttempt(db, T2, att)).toBe(false);
  });
  it("only the course's staff grade", async () => {
    expect(await p.canGrade(db, T1, "c1")).toBe(true);
    expect(await p.canGrade(db, T2, "c1")).toBe(false);
    expect(await p.canGrade(db, S1, "c1")).toBe(false);
  });
});

describe("doubts", () => {
  // T3 also teaches C1, but S1 is in T1's batch, so S1's doubts are routed to T1 only.
  const T3: Actor = { id: "t3", role: "teacher" };
  const d = { studentId: "s1", courseId: "c1", teacherId: "t1" };
  beforeAll(async () => {
    await db.insert(t.user).values({ id: "t3", name: "t3", email: "t3@example.com" });
    await db.insert(t.profiles).values({ id: "t3", role: "teacher" });
    await db.insert(t.teachers).values({ profileId: "t3" });
    await db.insert(t.courseTeachers).values({ courseId: "c1", teacherId: "t3" });
  });
  it("only enrolled students ask, in their own name", async () => {
    expect(await p.canAskDoubt(db, S1, "c1")).toBe(true);
    expect(await p.canAskDoubt(db, S2, "c1")).toBe(false);
    expect(await p.canAskDoubt(db, T1, "c1")).toBe(false);
  });
  it("the student, their assigned teacher and admins read and reply; other teachers of the course don't", async () => {
    for (const fn of [p.canReadDoubt, p.canReplyToDoubt]) {
      expect(await fn(db, S1, d)).toBe(true);
      expect(await fn(db, T1, d)).toBe(true);
      expect(await fn(db, admin, d)).toBe(true);
      expect(await fn(db, T3, d)).toBe(false);
      expect(await fn(db, S2, d)).toBe(false);
      expect(await fn(db, T2, d)).toBe(false);
      expect(await fn(db, anon, d)).toBe(false);
    }
  });
  it("a doubt awaiting a teacher is visible to the student and admins only", async () => {
    const waiting = { ...d, teacherId: null };
    expect(await p.canReadDoubt(db, S1, waiting)).toBe(true);
    expect(await p.canReadDoubt(db, admin, waiting)).toBe(true);
    expect(await p.canReadDoubt(db, T1, waiting)).toBe(false);
  });
  it("a teacher who no longer teaches the course loses the doubt", async () => {
    expect(await p.canReadDoubt(db, T2, { ...d, teacherId: "t2" })).toBe(false);
  });
  it("only the assigned teacher or an admin change status; the asker or assigned teacher attach files", async () => {
    expect(await p.canUpdateDoubtStatus(db, T1, d)).toBe(true);
    expect(await p.canUpdateDoubtStatus(db, admin, d)).toBe(true);
    expect(await p.canUpdateDoubtStatus(db, T3, d)).toBe(false);
    expect(await p.canUpdateDoubtStatus(db, S1, d)).toBe(false);
    expect(await p.canAttachToDoubt(db, S1, d)).toBe(true);
    expect(await p.canAttachToDoubt(db, T1, d)).toBe(true);
    expect(await p.canAttachToDoubt(db, T3, d)).toBe(false);
    expect(await p.canAttachToDoubt(db, S2, d)).toBe(false);
  });
  it("teachers write reply files only in their own folder", async () => {
    expect(await p.canWriteFile(db, T1, "replies/t1/u/1-a.png")).toBe(true);
    expect(await p.canWriteFile(db, T1, "replies/t3/u/1-a.png")).toBe(false);
    expect(await p.canWriteFile(db, S1, "replies/s1/u/1-a.png")).toBe(false);
  });
});

describe("orders, payments, library, AI tools", () => {
  it("orders are visible to the buyer and admins only", () => {
    expect(p.canReadOrder(S1, { userId: "s1" })).toBe(true);
    expect(p.canReadOrder(S2, { userId: "s1" })).toBe(false);
    expect(p.canReadOrder(T1, { userId: "s1" })).toBe(false);
    expect(p.canReadOrder(admin, { userId: "s1" })).toBe(true);
  });
  it("library search is for teachers and admins; files for admins", () => {
    expect(p.canSearchLibrary(T1)).toBe(true);
    expect(p.canSearchLibrary(S1)).toBe(false);
    expect(p.canReadLibraryQuestion(T1, { teacherId: "t1" })).toBe(true);
    expect(p.canReadLibraryQuestion(T2, { teacherId: "t1" })).toBe(false);
  });
  it("teacher AI tools only for courses they teach", async () => {
    expect(await p.canUseTeacherTools(db, T1, "c1")).toBe(true);
    expect(await p.canUseTeacherTools(db, T1, "c2")).toBe(false);
    expect(await p.canUseTeacherTools(db, admin, "c1")).toBe(false);
  });
  it("the question bank and unapproved syllabuses are staff-only", () => {
    expect(p.canUseQuestionBank(S1)).toBe(false);
    expect(p.canReadQualification(S1, { status: "draft" })).toBe(false);
    expect(p.canReadQualification(anon, { status: "approved" })).toBe(true);
    expect(p.canReadQualification(T1, { status: "draft" })).toBe(true);
  });
});

describe("files", () => {
  it("course notes: enrolled students and staff", async () => {
    expect(await p.canReadFile(db, S1, "notes/c1/ch1.pdf")).toBe(true);
    expect(await p.canReadFile(db, S2, "notes/c1/ch1.pdf")).toBe(false);
    expect(await p.canWriteFile(db, T1, "notes/c1/x.pdf")).toBe(true);
    expect(await p.canWriteFile(db, S1, "notes/c1/x.pdf")).toBe(false);
  });
  it("student uploads: own folder only; readable by them and their teachers", async () => {
    for (const area of ["submissions", "doubts", "attempts"]) {
      expect(await p.canWriteFile(db, S1, `${area}/s1/a.jpg`)).toBe(true);
      expect(await p.canWriteFile(db, S1, `${area}/s2/a.jpg`)).toBe(false);
      expect(await p.canReadFile(db, S2, `${area}/s1/a.jpg`)).toBe(false);
      expect(await p.canReadFile(db, T1, `${area}/s1/a.jpg`)).toBe(true);
      expect(await p.canReadFile(db, T2, `${area}/s1/a.jpg`)).toBe(false);
    }
  });
  it("library files are admin-only; unknown areas are closed", async () => {
    expect(await p.canReadFile(db, T1, "library/x.pdf")).toBe(false);
    expect(await p.canReadFile(db, admin, "library/x.pdf")).toBe(true);
    expect(await p.canReadFile(db, admin, "secret/x")).toBe(false);
    expect(await p.canWriteFile(db, anon, "avatars/s1/a.png")).toBe(false);
  });
  it("ensure() throws Forbidden", () => {
    expect(() => p.ensure(false)).toThrow(p.Forbidden);
  });
});

describe("batches: a teacher sees only their own batches' students", () => {
  // T4 also teaches C1 with their own batch "C1 – Batch 2" holding S5. T1 and T4
  // share the course but not each other's students.
  const T4: Actor = { id: "t4", role: "teacher" };
  const S5: Actor = { id: "s5", role: "student" };
  beforeAll(async () => {
    for (const [id, role] of [["t4", "teacher"], ["s5", "student"]] as const) {
      await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
      await db.insert(t.profiles).values({ id, role });
      if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
      else await db.insert(t.students).values({ profileId: id });
    }
    await db.insert(t.courseTeachers).values({ courseId: "c1", teacherId: "t4" });
    await db.insert(t.batches).values({ id: "b4", courseId: "c1", name: "C1 – Batch 2", number: 2, teacherId: "t4" });
    await db.insert(t.enrolments).values({ studentId: "s5", courseId: "c1", source: "admin", batchId: "b4" });
  });
  it("teachesStudent follows the batch, not just the course", async () => {
    expect(await p.teachesStudent(db, T1, "s1", "c1")).toBe(true);
    expect(await p.teachesStudent(db, T1, "s5", "c1")).toBe(false);
    expect(await p.teachesStudent(db, T4, "s5", "c1")).toBe(true);
    expect(await p.teachesStudent(db, T4, "s1", "c1")).toBe(false);
    expect(await p.teachesStudent(db, T2, "s1")).toBe(false);
    expect(await p.teachesStudent(db, admin, "s1")).toBe(false); // admins pass by role elsewhere
  });
  it("personal details, enrolments and work are limited to the batch's teacher", async () => {
    expect(await p.canViewStudent(db, T4, "s5")).toBe(true);
    expect(await p.canViewStudent(db, T4, "s1")).toBe(false);
    expect(await p.canViewStudent(db, T1, "s5")).toBe(false);
    expect(await p.canReadEnrolment(db, T1, { studentId: "s5", courseId: "c1" })).toBe(false);
    expect(await p.canReadEnrolment(db, T4, { studentId: "s5", courseId: "c1" })).toBe(true);
    expect(await p.canReadAttempt(db, T4, { studentId: "s1", courseId: "c1" })).toBe(false);
    expect(await p.canReadAttempt(db, T1, { studentId: "s1", courseId: "c1" })).toBe(true);
  });
  it("only the batch's teacher (or an admin) grades a student's work", async () => {
    const w = { studentId: "s5", courseId: "c1" };
    expect(await p.canGradeStudent(db, T4, w)).toBe(true);
    expect(await p.canGradeStudent(db, T1, w)).toBe(false);
    expect(await p.canGradeStudent(db, admin, w)).toBe(true);
    expect(await p.canGradeStudent(db, S5, w)).toBe(false);
    expect(await p.canGradeSubmission(db, T1, w)).toBe(false);
    expect(await p.canReadGrade(db, T1, w)).toBe(false);
    expect(await p.canReadGrade(db, T4, w)).toBe(true);
  });
  it("doubts go to the batch's teacher only", async () => {
    const d = { studentId: "s5", courseId: "c1", teacherId: "t4" };
    expect(await p.canReadDoubt(db, T4, d)).toBe(true);
    expect(await p.canReadDoubt(db, T1, d)).toBe(false);
    // A stale routing (doubt still pointing at T1 though S5 is T4's) doesn't let T1 in.
    expect(await p.canReadDoubt(db, T1, { ...d, teacherId: "t1" })).toBe(false);
  });
  it("a teacher removed from the course loses the batch's students", async () => {
    const { and, eq } = await import("drizzle-orm");
    await db.delete(t.courseTeachers).where(and(eq(t.courseTeachers.courseId, "c1"), eq(t.courseTeachers.teacherId, "t4")));
    expect(await p.teachesStudent(db, T4, "s5", "c1")).toBe(false);
    await db.insert(t.courseTeachers).values({ courseId: "c1", teacherId: "t4" });
  });
  it("batch membership gates batch-only assessments; only admins manage batches", async () => {
    expect(await p.inBatch(db, S1, "b1")).toBe(true);
    expect(await p.inBatch(db, S5, "b1")).toBe(false);
    expect(await p.inBatch(db, S5, "b4")).toBe(true);
    expect(p.canManageBatch(admin)).toBe(true);
    expect(p.canManageBatch(T1)).toBe(false);
    expect(p.canManageBatch(S1)).toBe(false);
  });
});
