import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

const sent: { to: string; subject: string }[] = [];
vi.mock("@/lib/email", () => ({ sendEmail: async (m: { to: string; subject: string }) => void sent.push(m) }));

const B = await import("@/lib/data/batches");

/**
 * Course C has teachers TA and TB. Course E has no teacher. TA also teaches
 * F, where they already have a student, so TA is busier overall.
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
  return B.placeStudent(db, studentId, courseId);
}
const batchOf = async (studentId: string, courseId: string) => (await B.studentBatch(db, studentId, courseId))?.batchId ?? null;
const doubt = async (id: string, studentId: string, courseId: string, status: "open" | "answered" | "closed" = "open") => {
  await db.insert(t.doubts).values({ id, studentId, courseId, question: "?", status });
  await B.syncDoubtRouting(db, courseId);
};
const doubtTeacher = async (id: string) => (await db.select({ id: t.doubts.teacherId }).from(t.doubts).where(eq(t.doubts.id, id)).get())?.id ?? null;

beforeAll(async () => {
  ({ db, close } = await freshDb());
  await person("admin", "admin");
  for (const id of ["ta", "tb", "tc"]) await person(id, "teacher");
  for (let i = 1; i <= 9; i++) await person(`s${i}`, "student");
  for (const id of ["c", "e", "f"]) await db.insert(t.courses).values({ id, slug: id, title: id.toUpperCase(), subject: "Economics", status: "published" });
  await db.insert(t.courseTeachers).values([
    { courseId: "c", teacherId: "ta" },
    { courseId: "c", teacherId: "tb" },
    { courseId: "f", teacherId: "ta" },
  ]);
  await enrol("s9", "f"); // TA's student in F: TA is busier overall
});
afterAll(() => close());
beforeEach(() => void (sent.length = 0));

describe("placing students on enrolment", () => {
  it("a course with teachers but no batch gets one for the least-busy teacher", async () => {
    expect(await enrol("s1", "c")).toBe("tb");
    const batch = await db.select().from(t.batches).where(eq(t.batches.id, (await batchOf("s1", "c"))!)).get();
    expect(batch).toMatchObject({ courseId: "c", name: "C – Batch 1", number: 1, teacherId: "tb" });
  });
  it("later students join the course's current (latest taught) batch", async () => {
    const made = await B.createBatch(db, "c", "ta");
    expect(made).toMatchObject({ ok: true, name: "C – Batch 2" });
    expect(await enrol("s2", "c")).toBe("ta");
    expect(await batchOf("s2", "c")).toBe(made.id);
    expect(await enrol("s3", "c")).toBe("ta"); // still Batch 2, not the older Batch 1
    expect(await batchOf("s3", "c")).toBe(made.id);
  });
  it("placing again keeps the student's batch", async () => {
    const before = await batchOf("s3", "c");
    await B.placeStudent(db, "s3", "c");
    expect(await batchOf("s3", "c")).toBe(before);
  });
  it("a course with no teacher leaves the student waiting and emails the admins", async () => {
    expect(await enrol("s4", "e")).toBeNull();
    expect(await batchOf("s4", "e")).toBeNull();
    expect(sent.map((m) => m.to)).toEqual(["admin@example.com"]);
  });
});

describe("myStudentIds", () => {
  it("lists only the students in the teacher's own batches", async () => {
    expect((await B.myStudentIds(db, "ta", "c")).sort()).toEqual(["s2", "s3"]);
    expect((await B.myStudentIds(db, "tb", "c")).sort()).toEqual(["s1"]);
    expect((await B.myStudentIds(db, "ta")).sort()).toEqual(["s2", "s3", "s9"]);
    expect(await B.myStudentIds(db, "tc")).toEqual([]);
  });
});

describe("admin batch management", () => {
  it("moving a student re-routes their unclosed doubts; closed ones stay", async () => {
    await doubt("d-open", "s1", "c");
    await doubt("d-closed", "s1", "c", "closed");
    expect(await doubtTeacher("d-open")).toBe("tb");
    const evening = (await batchOf("s2", "c"))!;
    expect(await B.moveStudent(db, "s1", "c", evening)).toEqual({ ok: true });
    expect(await batchOf("s1", "c")).toBe(evening);
    expect(await doubtTeacher("d-open")).toBe("ta");
    expect(await doubtTeacher("d-closed")).toBeNull(); // inserted closed, never routed
  });
  it("refuses a batch from another course or a student who isn't enrolled", async () => {
    const other = await B.createBatch(db, "f", "ta");
    expect((await B.moveStudent(db, "s1", "c", other.id!)).ok).toBe(false);
    expect((await B.moveStudent(db, "s8", "c", (await batchOf("s2", "c"))!)).ok).toBe(false);
  });
  it("opens batches only with a course teacher, numbered on from the last", async () => {
    expect((await B.createBatch(db, "c", "tc")).ok).toBe(false); // TC doesn't teach C
    const spare = await B.createBatch(db, "c", null);
    expect(spare).toMatchObject({ ok: true, name: "C – Batch 3" });
    // A teacherless batch is never the current one.
    expect(await B.pickBatch(db, "c")).toBe(await batchOf("s2", "c"));
  });
  it("a batch's new teacher takes over its students' open doubts", async () => {
    const evening = (await batchOf("s1", "c"))!;
    expect((await B.setBatchTeacher(db, evening, "tc")).ok).toBe(false); // not a course teacher
    expect(await B.setBatchTeacher(db, evening, "tb")).toEqual({ ok: true });
    expect(await doubtTeacher("d-open")).toBe("tb");
    await B.setBatchTeacher(db, evening, "ta");
    expect(await doubtTeacher("d-open")).toBe("ta");
  });
});

describe("teachers joining and leaving a course", () => {
  it("a new teacher gets the teacherless batches and the waiting students", async () => {
    await doubt("d-e", "s4", "e");
    expect(await doubtTeacher("d-e")).toBeNull();
    await db.insert(t.courseTeachers).values({ courseId: "e", teacherId: "tc" });
    await B.onTeacherAssigned(db, "e", "tc");
    expect(await batchOf("s4", "e")).not.toBeNull();
    expect((await B.studentBatch(db, "s4", "e"))?.teacherId).toBe("tc");
    expect(await doubtTeacher("d-e")).toBe("tc");
  });
  it("a released teacher's batches go to the least-busy remaining teacher, with the doubts", async () => {
    await B.releaseTeacher(db, "ta", "c");
    expect(await db.select().from(t.courseTeachers).where(and(eq(t.courseTeachers.courseId, "c"), eq(t.courseTeachers.teacherId, "ta"))).get()).toBeUndefined();
    expect((await B.studentBatch(db, "s1", "c"))?.teacherId).toBe("tb");
    expect(await doubtTeacher("d-open")).toBe("tb");
    expect(await B.myStudentIds(db, "ta", "c")).toEqual([]);
  });
  it("releasing the last teacher leaves batches waiting and alerts the admins", async () => {
    await B.releaseTeacher(db, "tc", "e");
    expect((await B.studentBatch(db, "s4", "e"))?.teacherId).toBeNull();
    expect(await doubtTeacher("d-e")).toBeNull();
    expect(sent.length).toBeGreaterThan(0);
  });
});

describe("a teacher's course page (roster)", () => {
  it("shows only the teacher's own batches and students, with their own counts", async () => {
    const { teacherRoster, teacherCourseCounts } = await import("@/lib/data/roster");
    await db.insert(t.courses).values({ id: "g", slug: "g", title: "G", subject: "Business", status: "published" });
    await db.insert(t.courseTeachers).values([
      { courseId: "g", teacherId: "ta" },
      { courseId: "g", teacherId: "tb" },
    ]);
    const mine = await B.createBatch(db, "g", "ta");
    const theirs = await B.createBatch(db, "g", "tb");
    await db.insert(t.enrolments).values([
      { studentId: "s5", courseId: "g", source: "admin", batchId: mine.id },
      { studentId: "s6", courseId: "g", source: "admin", batchId: theirs.id },
    ]);
    await doubt("g1", "s5", "g");
    await doubt("g2", "s6", "g");

    const ra = await teacherRoster(db, "ta", "g");
    expect(ra.batches.map((b) => b.name)).toEqual(["G – Batch 1"]);
    expect(ra.students.map((s) => s.id)).toEqual(["s5"]);
    expect(ra.students[0].waitingDoubts).toBe(1);

    const rb = await teacherRoster(db, "tb", "g");
    expect(rb.students.map((s) => s.id)).toEqual(["s6"]);
    expect((await teacherRoster(db, "tc", "g")).students).toEqual([]);

    const counts = await teacherCourseCounts(db, "ta");
    expect(counts.students.get("g")).toBe(1);
    expect(counts.doubts.get("g")).toBe(1);
  });
});

describe("batch names", () => {
  const course = async (id: string, title: string, offeringId: string | null, level: string | null) => {
    await db.insert(t.courses).values({ id, slug: id, title, subject: "Economics", status: "published", offeringId, level });
    await db.insert(t.courseTeachers).values({ courseId: id, teacherId: "tb" });
  };
  it("names batches after the programme, board (when several), subject and level", async () => {
    await course("n-ib", "Anything", "ib-economics", "hl");
    await course("n-ig", "Anything", "igcse-economics-cie", "full");
    await course("n-ap", "Anything", "ap-microeconomics", "full");
    await course("n-al", "Anything", "a-level-economics-cie", "as");
    await course("n-ol", "Anything", "o-level-economics-cie", "full");
    const names: Record<string, string> = {};
    for (const id of ["n-ib", "n-ig", "n-ap", "n-al", "n-ol"]) names[id] = (await B.createBatch(db, id, "tb")).name!;
    expect(names).toEqual({
      "n-ib": "IB Economics HL – Batch 1",
      "n-ig": "IGCSE Cambridge Economics – Batch 1",
      "n-ap": "AP Microeconomics – Batch 1",
      "n-al": "AS & A Level Cambridge Economics AS Level – Batch 1",
      "n-ol": "O Level Economics – Batch 1",
    });
  });
  it("renames a course's batches when its subject page or level changes", async () => {
    await db.update(t.courses).set({ level: "sl" }).where(eq(t.courses.id, "n-ib"));
    await B.renameCourseBatches(db, "n-ib");
    expect((await db.select({ name: t.batches.name }).from(t.batches).where(eq(t.batches.courseId, "n-ib"))).map((r) => r.name)).toEqual([
      "IB Economics SL – Batch 1",
    ]);
  });
  it("the migration's SQL rename gives the same names as the app", async () => {
    const { readFileSync } = await import("node:fs");
    const sqlText = readFileSync("drizzle/migrations/0011_batch_numbers.sql", "utf8").split("--> statement-breakpoint")[2];
    await db.update(t.batches).set({ name: sql`'old-' || id` });
    await db.run(sql.raw(sqlText));
    const rows = await db.select({ courseId: t.batches.courseId, number: t.batches.number, name: t.batches.name }).from(t.batches);
    expect(rows.length).toBeGreaterThan(5);
    for (const r of rows) expect(r.name).toBe(`${await B.courseBatchBase(db, r.courseId)} – Batch ${r.number}`);
  });
});
