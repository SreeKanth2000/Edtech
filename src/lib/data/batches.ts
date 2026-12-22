import "server-only";
import { and, asc, count, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { t } from "@/db";
import { brand } from "@/config/brand";
import { sendEmail } from "@/lib/email";

/*
 * Students are grouped into batches per course (a course is one programme +
 * board + subject + level). Each batch has one teacher from the course's
 * teachers, and a student is in exactly one batch per course
 * (enrolments.batch_id). The batch's teacher is the student's teacher: their
 * doubts are routed there (doubts.teacher_id, kept in sync here) and only
 * that teacher sees the student's progress, grading and personal details.
 *
 * New enrolments join the course batch with the fewest students (ties: the
 * teacher with fewer students overall). A course with teachers but no batch
 * gets one for its least-busy teacher. A course with no teacher leaves the
 * student waiting and emails the admins.
 */

type Result = { ok: true } | { ok: false; error: string };

/** Re-points every unclosed doubt in the course at the teacher of the student's batch. */
export async function syncDoubtRouting(db: Db, courseId: string) {
  await db
    .update(t.doubts)
    .set({
      teacherId: sql`(select b.teacher_id from enrolments e join batches b on b.id = e.batch_id
        where e.student_id = ${t.doubts.studentId} and e.course_id = ${t.doubts.courseId})`,
    })
    .where(and(eq(t.doubts.courseId, courseId), ne(t.doubts.status, "closed")));
}

async function courseTeacherIds(db: Db, courseId: string) {
  const rows = await db.select({ id: t.courseTeachers.teacherId }).from(t.courseTeachers).where(eq(t.courseTeachers.courseId, courseId));
  return rows.map((r) => r.id);
}

/** Students per teacher across all their batches. */
async function teacherLoads(db: Db, teacherIds: string[]) {
  if (teacherIds.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ id: t.batches.teacherId, n: count() })
    .from(t.enrolments)
    .innerJoin(t.batches, eq(t.batches.id, t.enrolments.batchId))
    .where(inArray(t.batches.teacherId, teacherIds))
    .groupBy(t.batches.teacherId);
  return new Map(rows.map((r) => [r.id as string, r.n]));
}

/** The course teacher with the fewest students overall (ties by id), or null. */
async function leastBusyTeacher(db: Db, courseId: string, except?: string) {
  const ids = (await courseTeacherIds(db, courseId)).filter((id) => id !== except);
  if (ids.length === 0) return null;
  const load = await teacherLoads(db, ids);
  ids.sort((a, b) => (load.get(a) ?? 0) - (load.get(b) ?? 0) || a.localeCompare(b));
  return ids[0];
}

/** "Batch A", "Batch B", … the first letter name not used in this course. */
async function nextBatchName(db: Db, courseId: string) {
  const used = new Set((await db.select({ name: t.batches.name }).from(t.batches).where(eq(t.batches.courseId, courseId))).map((r) => r.name));
  for (let i = 0; ; i++) {
    const label = i < 26 ? String.fromCharCode(65 + i) : String(i + 1);
    if (!used.has(`Batch ${label}`)) return `Batch ${label}`;
  }
}

/**
 * The batch a new student should join: among batches taught by a current
 * course teacher, the one with the fewest students (ties: less busy teacher,
 * then name). Creates one for the least-busy teacher if none exists. With no
 * teacher at all, the smallest teacherless batch, or null.
 */
export async function pickBatch(db: Db, courseId: string): Promise<string | null> {
  const teacherIds = await courseTeacherIds(db, courseId);
  const batches = await db
    .select({ id: t.batches.id, name: t.batches.name, teacherId: t.batches.teacherId })
    .from(t.batches)
    .where(eq(t.batches.courseId, courseId));
  const sizes = new Map(
    (
      await db
        .select({ id: t.enrolments.batchId, n: count() })
        .from(t.enrolments)
        .where(and(eq(t.enrolments.courseId, courseId), isNotNull(t.enrolments.batchId)))
        .groupBy(t.enrolments.batchId)
    ).map((r) => [r.id as string, r.n]),
  );
  const size = (id: string) => sizes.get(id) ?? 0;

  const taught = batches.filter((b) => b.teacherId && teacherIds.includes(b.teacherId));
  if (taught.length > 0) {
    const load = await teacherLoads(db, teacherIds);
    taught.sort(
      (a, b) => size(a.id) - size(b.id) || (load.get(a.teacherId!) ?? 0) - (load.get(b.teacherId!) ?? 0) || a.name.localeCompare(b.name),
    );
    return taught[0].id;
  }

  const teacherId = await leastBusyTeacher(db, courseId);
  if (teacherId) {
    const id = crypto.randomUUID();
    await db.insert(t.batches).values({ id, courseId, name: await nextBatchName(db, courseId), teacherId });
    return id;
  }

  if (batches.length === 0) return null;
  batches.sort((a, b) => size(a.id) - size(b.id) || a.name.localeCompare(b.name));
  return batches[0].id;
}

/** The student's batch and its teacher in a course (both null if not placed). */
export async function studentBatch(db: Db, studentId: string, courseId: string) {
  const row = await db
    .select({ batchId: t.enrolments.batchId, teacherId: t.batches.teacherId })
    .from(t.enrolments)
    .leftJoin(t.batches, eq(t.batches.id, t.enrolments.batchId))
    .where(and(eq(t.enrolments.studentId, studentId), eq(t.enrolments.courseId, courseId)))
    .get();
  return row ? { batchId: row.batchId, teacherId: row.teacherId ?? null } : null;
}

/**
 * Puts an enrolled student in a batch if they aren't in one yet (called on
 * every enrolment). Returns their teacher, or null when the course has none
 * yet; the admins are told.
 */
export async function placeStudent(db: Db, studentId: string, courseId: string): Promise<string | null> {
  const current = await studentBatch(db, studentId, courseId);
  if (!current) return null;
  if (current.batchId) {
    if (!current.teacherId) await alertAdminsAwaitingTeacher(db, studentId, courseId);
    return current.teacherId;
  }
  const batchId = await pickBatch(db, courseId);
  if (batchId) {
    await db
      .update(t.enrolments)
      .set({ batchId })
      .where(and(eq(t.enrolments.studentId, studentId), eq(t.enrolments.courseId, courseId)));
    await syncDoubtRouting(db, courseId);
  }
  const placed = await studentBatch(db, studentId, courseId);
  if (!placed?.teacherId) await alertAdminsAwaitingTeacher(db, studentId, courseId);
  return placed?.teacherId ?? null;
}

/** Admin: moves a student to another batch of the same course. Unclosed doubts follow to its teacher. */
export async function moveStudent(db: Db, studentId: string, courseId: string, batchId: string): Promise<Result> {
  const batch = await db
    .select({ id: t.batches.id })
    .from(t.batches)
    .where(and(eq(t.batches.id, batchId), eq(t.batches.courseId, courseId)))
    .get();
  if (!batch) return { ok: false, error: "That batch isn't part of this course." };
  const moved = await db
    .update(t.enrolments)
    .set({ batchId })
    .where(and(eq(t.enrolments.studentId, studentId), eq(t.enrolments.courseId, courseId)))
    .returning({ id: t.enrolments.id });
  if (moved.length === 0) return { ok: false, error: "That student isn't enrolled in this course." };
  await syncDoubtRouting(db, courseId);
  return { ok: true };
}

/** Admin: a new batch in a course, optionally with its teacher (who must teach the course). */
export async function createBatch(db: Db, courseId: string, name: string, teacherId: string | null): Promise<Result & { id?: string }> {
  const n = name.trim();
  if (!n) return { ok: false, error: "Give the batch a name." };
  if (n.length > 80) return { ok: false, error: "Keep the name under 80 characters." };
  if (teacherId && !(await courseTeacherIds(db, courseId)).includes(teacherId)) {
    return { ok: false, error: "That teacher isn't assigned to this course." };
  }
  const clash = await db
    .select({ id: t.batches.id })
    .from(t.batches)
    .where(and(eq(t.batches.courseId, courseId), eq(t.batches.name, n)))
    .get();
  if (clash) return { ok: false, error: "This course already has a batch with that name." };
  const id = crypto.randomUUID();
  await db.insert(t.batches).values({ id, courseId, name: n, teacherId });
  // A new taught batch can take students who were waiting for one.
  if (teacherId) await placeWaitingStudents(db, courseId);
  return { ok: true, id };
}

/** Admin: renames a batch (names are unique within a course). */
export async function renameBatch(db: Db, batchId: string, name: string): Promise<Result> {
  const n = name.trim();
  if (!n) return { ok: false, error: "Give the batch a name." };
  if (n.length > 80) return { ok: false, error: "Keep the name under 80 characters." };
  const batch = await db.select({ courseId: t.batches.courseId }).from(t.batches).where(eq(t.batches.id, batchId)).get();
  if (!batch) return { ok: false, error: "Batch not found." };
  const clash = await db
    .select({ id: t.batches.id })
    .from(t.batches)
    .where(and(eq(t.batches.courseId, batch.courseId), eq(t.batches.name, n), ne(t.batches.id, batchId)))
    .get();
  if (clash) return { ok: false, error: "This course already has a batch with that name." };
  await db.update(t.batches).set({ name: n }).where(eq(t.batches.id, batchId));
  return { ok: true };
}

/** Admin: gives a batch to another of the course's teachers; its students' unclosed doubts follow. */
export async function setBatchTeacher(db: Db, batchId: string, teacherId: string): Promise<Result> {
  const batch = await db.select({ courseId: t.batches.courseId }).from(t.batches).where(eq(t.batches.id, batchId)).get();
  if (!batch) return { ok: false, error: "Batch not found." };
  if (!(await courseTeacherIds(db, batch.courseId)).includes(teacherId)) {
    return { ok: false, error: "That teacher isn't assigned to this course." };
  }
  await db.update(t.batches).set({ teacherId }).where(eq(t.batches.id, batchId));
  await syncDoubtRouting(db, batch.courseId);
  return { ok: true };
}

/** Puts every enrolled student without a batch into one, one at a time so batches stay even. */
export async function placeWaitingStudents(db: Db, courseId: string): Promise<number> {
  const waiting = await db
    .select({ studentId: t.enrolments.studentId })
    .from(t.enrolments)
    .where(and(eq(t.enrolments.courseId, courseId), isNull(t.enrolments.batchId)))
    .orderBy(asc(t.enrolments.createdAt));
  let placed = 0;
  for (const w of waiting) {
    const batchId = await pickBatch(db, courseId);
    if (!batchId) break;
    await db
      .update(t.enrolments)
      .set({ batchId })
      .where(and(eq(t.enrolments.studentId, w.studentId), eq(t.enrolments.courseId, courseId)));
    placed++;
  }
  if (placed > 0) await syncDoubtRouting(db, courseId);
  return placed;
}

/**
 * After an admin assigns a teacher to a course: batches without a teacher
 * become theirs, and students waiting for a batch are placed.
 */
export async function onTeacherAssigned(db: Db, courseId: string, teacherId: string) {
  await db
    .update(t.batches)
    .set({ teacherId })
    .where(and(eq(t.batches.courseId, courseId), isNull(t.batches.teacherId)));
  await placeWaitingStudents(db, courseId);
  await syncDoubtRouting(db, courseId);
}

/**
 * Takes a teacher off one course (or every course when courseId is omitted,
 * e.g. they stopped being a teacher). Their batches there move to the
 * course's least-busy remaining teacher, or wait without one.
 */
export async function releaseTeacher(db: Db, teacherId: string, courseId?: string) {
  const courses = courseId
    ? [courseId]
    : (await db.select({ id: t.courseTeachers.courseId }).from(t.courseTeachers).where(eq(t.courseTeachers.teacherId, teacherId))).map((r) => r.id);
  for (const c of courses) {
    await db.delete(t.courseTeachers).where(and(eq(t.courseTeachers.courseId, c), eq(t.courseTeachers.teacherId, teacherId)));
    const batches = await db
      .select({ id: t.batches.id, name: t.batches.name })
      .from(t.batches)
      .where(and(eq(t.batches.courseId, c), eq(t.batches.teacherId, teacherId)));
    for (const b of batches) {
      const next = await leastBusyTeacher(db, c);
      await db.update(t.batches).set({ teacherId: next }).where(eq(t.batches.id, b.id));
      if (!next) await alertAdminsBatchWithoutTeacher(db, c, b.name);
    }
    await syncDoubtRouting(db, c);
  }
}

/** The ids of students in this teacher's batches of a course (only while they still teach it). */
export async function myStudentIds(db: Db, teacherId: string, courseId?: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ id: t.enrolments.studentId })
    .from(t.enrolments)
    .innerJoin(t.batches, eq(t.batches.id, t.enrolments.batchId))
    .innerJoin(t.courseTeachers, and(eq(t.courseTeachers.courseId, t.batches.courseId), eq(t.courseTeachers.teacherId, t.batches.teacherId)))
    .where(and(eq(t.batches.teacherId, teacherId), courseId ? eq(t.enrolments.courseId, courseId) : undefined));
  return rows.map((r) => r.id);
}

async function emailAdmins(db: Db, key: string, subject: string, text: string) {
  try {
    const admins = await db
      .select({ email: t.user.email })
      .from(t.profiles)
      .innerJoin(t.user, eq(t.user.id, t.profiles.id))
      .where(eq(t.profiles.role, "admin"));
    for (const { email } of admins) {
      if (!email || email.endsWith("@phone.invalid")) continue;
      await sendEmail({ to: email, key: `${key}:${email}`, subject, text });
    }
  } catch (err) {
    console.error("Couldn't email the admins", err);
  }
}

/** Emails every admin that a student is enrolled in a course with no teacher for them yet. */
async function alertAdminsAwaitingTeacher(db: Db, studentId: string, courseId: string) {
  const [student, course] = await Promise.all([
    db.select({ name: t.profiles.fullName }).from(t.profiles).where(eq(t.profiles.id, studentId)).get(),
    db.select({ title: t.courses.title }).from(t.courses).where(eq(t.courses.id, courseId)).get(),
  ]);
  await emailAdmins(
    db,
    `awaiting-teacher:${studentId}:${courseId}`,
    `A student is waiting for a teacher: ${course?.title ?? "a course"}`,
    `${student?.name || "A student"} enrolled in "${course?.title ?? "a course"}", which has no teacher for them yet. Their doubts will wait until one is assigned.

Assign a teacher: ${brand.url}/admin/courses/${courseId}`,
  );
}

async function alertAdminsBatchWithoutTeacher(db: Db, courseId: string, batchName: string) {
  const course = await db.select({ title: t.courses.title }).from(t.courses).where(eq(t.courses.id, courseId)).get();
  await emailAdmins(
    db,
    `batch-no-teacher:${courseId}:${batchName}`,
    `${batchName} in ${course?.title ?? "a course"} has no teacher`,
    `The course "${course?.title ?? ""}" has no teacher left for ${batchName}, so its students' doubts are waiting.

Assign a teacher: ${brand.url}/admin/courses/${courseId}`,
  );
}
