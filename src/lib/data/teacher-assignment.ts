import "server-only";
import { and, asc, count, eq, inArray, isNull, ne } from "drizzle-orm";
import type { Db } from "@/db";
import { t } from "@/db";
import { brand } from "@/config/brand";
import { sendEmail } from "@/lib/email";

/*
 * Every enrolment has one assigned teacher from that course's teachers
 * (enrolments.teacher_id), and the student's doubts for the course go to
 * that teacher (doubts.teacher_id). New enrolments go to the course teacher
 * with the fewest students in the course (ties: fewest students overall).
 * With no teacher yet the enrolment waits (teacher_id null) and admins are
 * told; assigning a teacher to the course later picks those students up.
 */

/** The course teacher with the fewest students in this course, or null if it has none. */
export async function pickTeacher(db: Db, courseId: string): Promise<string | null> {
  const teachers = await db
    .select({ id: t.courseTeachers.teacherId })
    .from(t.courseTeachers)
    .where(eq(t.courseTeachers.courseId, courseId));
  if (teachers.length === 0) return null;
  const ids = teachers.map((x) => x.id);

  const [inCourse, overall] = await Promise.all([
    db
      .select({ id: t.enrolments.teacherId, n: count() })
      .from(t.enrolments)
      .where(and(eq(t.enrolments.courseId, courseId), inArray(t.enrolments.teacherId, ids)))
      .groupBy(t.enrolments.teacherId),
    db
      .select({ id: t.enrolments.teacherId, n: count() })
      .from(t.enrolments)
      .where(inArray(t.enrolments.teacherId, ids))
      .groupBy(t.enrolments.teacherId),
  ]);
  const load = (rows: { id: string | null; n: number }[], id: string) => rows.find((r) => r.id === id)?.n ?? 0;
  ids.sort((a, b) => load(inCourse, a) - load(inCourse, b) || load(overall, a) - load(overall, b) || a.localeCompare(b));
  return ids[0];
}

/** Points the student's enrolment, and their unclosed doubts in the course, at this teacher (or none). */
async function routeTo(db: Db, studentId: string, courseId: string, teacherId: string | null) {
  await db.batch([
    db
      .update(t.enrolments)
      .set({ teacherId })
      .where(and(eq(t.enrolments.studentId, studentId), eq(t.enrolments.courseId, courseId))),
    db
      .update(t.doubts)
      .set({ teacherId })
      .where(and(eq(t.doubts.studentId, studentId), eq(t.doubts.courseId, courseId), ne(t.doubts.status, "closed"))),
  ]);
}

/**
 * Makes sure an enrolment has a teacher: keeps a current one who still
 * teaches the course, otherwise picks the least-loaded teacher. Returns the
 * teacher, or null when the course has none (admins are alerted).
 */
export async function ensureStudentTeacher(db: Db, studentId: string, courseId: string): Promise<string | null> {
  const enrolment = await db
    .select({ teacherId: t.enrolments.teacherId })
    .from(t.enrolments)
    .where(and(eq(t.enrolments.studentId, studentId), eq(t.enrolments.courseId, courseId)))
    .get();
  if (!enrolment) return null;

  if (enrolment.teacherId) {
    const still = await db
      .select({ id: t.courseTeachers.teacherId })
      .from(t.courseTeachers)
      .where(and(eq(t.courseTeachers.courseId, courseId), eq(t.courseTeachers.teacherId, enrolment.teacherId)))
      .get();
    if (still) return enrolment.teacherId;
  }

  const teacherId = await pickTeacher(db, courseId);
  await routeTo(db, studentId, courseId, teacherId);
  if (!teacherId) await alertAdminsAwaitingTeacher(db, studentId, courseId);
  return teacherId;
}

/** Admin reassignment: the teacher must teach the course. Unclosed doubts move with the student. */
export async function reassignStudentTeacher(
  db: Db,
  studentId: string,
  courseId: string,
  teacherId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const teaches = await db
    .select({ id: t.courseTeachers.teacherId })
    .from(t.courseTeachers)
    .where(and(eq(t.courseTeachers.courseId, courseId), eq(t.courseTeachers.teacherId, teacherId)))
    .get();
  if (!teaches) return { ok: false, error: "That teacher isn't assigned to this course." };
  const enrolment = await db
    .select({ id: t.enrolments.id })
    .from(t.enrolments)
    .where(and(eq(t.enrolments.studentId, studentId), eq(t.enrolments.courseId, courseId)))
    .get();
  if (!enrolment) return { ok: false, error: "That student isn't enrolled in this course." };
  await routeTo(db, studentId, courseId, teacherId);
  return { ok: true };
}

/** Gives every waiting student in the course a teacher, one at a time so the load stays even. */
export async function assignWaitingStudents(db: Db, courseId: string): Promise<number> {
  const waiting = await db
    .select({ studentId: t.enrolments.studentId })
    .from(t.enrolments)
    .where(and(eq(t.enrolments.courseId, courseId), isNull(t.enrolments.teacherId)))
    .orderBy(asc(t.enrolments.createdAt));
  let assigned = 0;
  for (const w of waiting) {
    const teacherId = await pickTeacher(db, courseId);
    if (!teacherId) break;
    await routeTo(db, w.studentId, courseId, teacherId);
    assigned++;
  }
  return assigned;
}

/** When someone stops teaching (role change), their students move to the course's other teachers, or wait. */
export async function releaseTeacher(db: Db, teacherId: string) {
  const affected = await db
    .select({ studentId: t.enrolments.studentId, courseId: t.enrolments.courseId })
    .from(t.enrolments)
    .where(eq(t.enrolments.teacherId, teacherId));
  await db.delete(t.courseTeachers).where(eq(t.courseTeachers.teacherId, teacherId));
  for (const e of affected) await ensureStudentTeacher(db, e.studentId, e.courseId);
}

/** Emails every admin that a student is enrolled in a course with no teacher yet. */
async function alertAdminsAwaitingTeacher(db: Db, studentId: string, courseId: string) {
  try {
    const [admins, student, course] = await Promise.all([
      db.select({ email: t.user.email }).from(t.profiles).innerJoin(t.user, eq(t.user.id, t.profiles.id)).where(eq(t.profiles.role, "admin")),
      db.select({ name: t.profiles.fullName }).from(t.profiles).where(eq(t.profiles.id, studentId)).get(),
      db.select({ title: t.courses.title }).from(t.courses).where(eq(t.courses.id, courseId)).get(),
    ]);
    const to = admins.map((a) => a.email).filter((e) => e && !e.endsWith("@phone.invalid"));
    for (const email of to)
      await sendEmail({
        to: email,
        key: `awaiting-teacher:${studentId}:${courseId}:${email}`,
        subject: `A student is waiting for a teacher: ${course?.title ?? "a course"}`,
        text: `${student?.name || "A student"} enrolled in "${course?.title ?? "a course"}", which has no teacher yet. Their doubts will wait until one is assigned.

Assign a teacher: ${brand.url}/admin/courses/${courseId}`,
      });
  } catch (err) {
    console.error("Couldn't alert admins about a student awaiting a teacher", err);
  }
}
