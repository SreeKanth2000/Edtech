import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

const sent: { to: string; subject: string }[] = [];
vi.mock("@/lib/email", () => ({ sendEmail: async (m: { to: string; subject: string }) => void sent.push(m) }));

const {
  assignWaitingStudents,
  ensureStudentTeacher,
  pickTeacher,
  reassignStudentTeacher,
  releaseTeacher,
} = await import("@/lib/data/teacher-assignment");

/**
 * Course C has teachers TA and TB; course E has none. TA also teaches F,
 * where they already have a student, so TA is busier overall.
 */
let db: Db;
let close: () => void;

async function person(id: string, role: t.Role) {
  await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
  await db.insert(t.profiles).values({ id, role, fullName: id.toUpperCase() });
  if (role === "student") await db.insert(t.students).values({ profileId: id });
  if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
}
async function enrol(studentId: string, courseId: string) {
  await db.insert(t.enrolments).values({ studentId, courseId, source: "admin" });
  return ensureStudentTeacher(db, studentId, courseId);
}
const teacherOf = async (studentId: string, courseId: string) =>
  (await db
    .select({ id: t.enrolments.teacherId })
    .from(t.enrolments)
    .where(and(eq(t.enrolments.studentId, studentId), eq(t.enrolments.courseId, courseId)))
    .get())?.id ?? null;

beforeAll(async () => {
  ({ db, close } = await freshDb());
  await person("admin", "admin");
  for (const id of ["ta", "tb", "tc"]) await person(id, "teacher");
  for (const id of ["s1", "s2", "s3", "s4", "s5", "s6"]) await person(id, "student");
  for (const id of ["c", "e", "f"]) await db.insert(t.courses).values({ id, slug: id, title: `Course ${id}`, subject: "Economics", status: "published" });
  await db.insert(t.courseTeachers).values([
    { courseId: "c", teacherId: "ta" },
    { courseId: "c", teacherId: "tb" },
    { courseId: "f", teacherId: "ta" },
  ]);
  await enrol("s6", "f"); // TA: 1 student overall
});
afterAll(() => close());
beforeEach(() => void (sent.length = 0));

describe("assigning students to teachers", () => {
  it("picks the teacher with the fewest students in the course, then overall", async () => {
    expect(await pickTeacher(db, "c")).toBe("tb"); // both have 0 in C; TB has fewer overall
    expect(await enrol("s1", "c")).toBe("tb");
    expect(await enrol("s2", "c")).toBe("ta"); // now TB has 1 in C, TA has 0
    expect(await enrol("s3", "c")).toBe("tb"); // 1 each in C; TB has fewer overall
  });

  it("keeps an existing teacher who still teaches the course", async () => {
    expect(await ensureStudentTeacher(db, "s1", "c")).toBe("tb");
  });

  it("leaves the student awaiting a teacher, and emails admins, when the course has none", async () => {
    expect(await enrol("s4", "e")).toBeNull();
    expect(await teacherOf("s4", "e")).toBeNull();
    expect(sent.map((m) => m.to)).toEqual(["admin@example.com"]);
    expect(sent[0].subject).toContain("Course e");
  });

  it("routes a waiting student's doubts once the course gets a teacher", async () => {
    await db.insert(t.doubts).values({ id: "dw", courseId: "e", studentId: "s4", question: "Help?", teacherId: null });
    await db.insert(t.courseTeachers).values({ courseId: "e", teacherId: "tc" });
    expect(await assignWaitingStudents(db, "e")).toBe(1);
    expect(await teacherOf("s4", "e")).toBe("tc");
    expect((await db.select().from(t.doubts).where(eq(t.doubts.id, "dw")).get())?.teacherId).toBe("tc");
  });
});

describe("reassigning", () => {
  it("moves unclosed doubts with the student; closed ones stay", async () => {
    await db.insert(t.doubts).values([
      { id: "d-open", courseId: "c", studentId: "s1", question: "q1", teacherId: "tb", status: "open" },
      { id: "d-ans", courseId: "c", studentId: "s1", question: "q2", teacherId: "tb", status: "answered" },
      { id: "d-closed", courseId: "c", studentId: "s1", question: "q3", teacherId: "tb", status: "closed" },
    ]);
    expect(await reassignStudentTeacher(db, "s1", "c", "ta")).toEqual({ ok: true });
    expect(await teacherOf("s1", "c")).toBe("ta");
    const rows = await db.select({ id: t.doubts.id, teacherId: t.doubts.teacherId }).from(t.doubts).where(eq(t.doubts.studentId, "s1"));
    expect(Object.fromEntries(rows.map((r) => [r.id, r.teacherId]))).toEqual({ "d-open": "ta", "d-ans": "ta", "d-closed": "tb" });
  });

  it("refuses a teacher who doesn't teach the course, or a student who isn't enrolled", async () => {
    expect((await reassignStudentTeacher(db, "s2", "c", "tc")).ok).toBe(false);
    expect((await reassignStudentTeacher(db, "s5", "c", "ta")).ok).toBe(false);
  });

  it("when a teacher stops teaching, their students move to the course's other teacher", async () => {
    await releaseTeacher(db, "ta");
    expect(await teacherOf("s1", "c")).toBe("tb");
    expect(await teacherOf("s2", "c")).toBe("tb");
    // F had only TA: its student now waits, and admins hear about it.
    expect(await teacherOf("s6", "f")).toBeNull();
    expect(sent.some((m) => m.subject.includes("Course f"))).toBe(true);
  });
});
