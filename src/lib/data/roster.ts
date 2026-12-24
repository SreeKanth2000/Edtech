import "server-only";
import { and, asc, count, eq, isNull, sql, type AnyColumn } from "drizzle-orm";
import type { Db } from "@/db";
import { t } from "@/db";

/*
 * A teacher's view of one course: their own batches in it and the students in
 * those batches, with each student's progress, quiz average, unanswered doubts
 * and work waiting to be graded. Other teachers' batches never appear.
 *
 * Every per-student query joins back to the teacher's enrolments instead of
 * passing a list of student ids, so it stays within D1's bound-parameter limit
 * however big the batches get.
 */

export type RosterBatch = { id: string; name: string; students: number };
export type RosterStudent = {
  id: string;
  name: string;
  email: string | null;
  batchId: string;
  completed: number;
  quizPercent: number | null;
  quizCount: number;
  waitingDoubts: number;
  toGrade: number;
  mobile: string | null;
  parentMobile: string | null;
  schoolName: string | null;
  grade: string | null;
  syllabus: string | null;
  city: string | null;
};

export async function teacherRoster(db: Db, teacherId: string, courseId: string) {
  const E = t.enrolments;
  const B = t.batches;
  // The teacher's batches in this course, only while they still teach it.
  const mine = and(eq(B.courseId, courseId), eq(B.teacherId, teacherId));
  const taught = and(eq(t.courseTeachers.courseId, B.courseId), eq(t.courseTeachers.teacherId, B.teacherId));
  // Joins an aggregate's student column onto this teacher's enrolments in the course.
  const myEnrolment = (studentCol: AnyColumn) =>
    db
      .select({ id: E.studentId })
      .from(E)
      .innerJoin(B, eq(B.id, E.batchId))
      .innerJoin(t.courseTeachers, taught)
      .where(and(mine, eq(E.courseId, courseId), eq(E.studentId, studentCol)));

  const [batchRows, studentRows, lessonCount] = await Promise.all([
    db
      .select({ id: B.id, name: B.name, students: count(E.id) })
      .from(B)
      .innerJoin(t.courseTeachers, taught)
      .leftJoin(E, eq(E.batchId, B.id))
      .where(mine)
      .groupBy(B.id, B.name)
      .orderBy(asc(B.number)),
    db
      .select({
        id: E.studentId,
        batchId: B.id,
        name: t.profiles.fullName,
        email: t.user.email,
        mobile: t.profileDetails.mobile,
        parentMobile: t.profileDetails.parentMobile,
        schoolName: t.profileDetails.schoolName,
        grade: t.profileDetails.grade,
        syllabus: t.profileDetails.syllabus,
        city: t.profileDetails.city,
      })
      .from(E)
      .innerJoin(B, eq(B.id, E.batchId))
      .innerJoin(t.courseTeachers, taught)
      .innerJoin(t.profiles, eq(t.profiles.id, E.studentId))
      .innerJoin(t.user, eq(t.user.id, E.studentId))
      .leftJoin(t.profileDetails, eq(t.profileDetails.profileId, E.studentId))
      .where(and(mine, eq(E.courseId, courseId)))
      .orderBy(asc(t.profiles.fullName)),
    db.select({ n: count() }).from(t.lessons).where(eq(t.lessons.courseId, courseId)).get(),
  ]);

  const none = studentRows.length === 0;
  const [progress, quizzes, doubts, subs, attempts] = none
    ? [[], [], [], [], []]
    : await Promise.all([
        db
          .select({ id: t.lessonProgress.studentId, n: count() })
          .from(t.lessonProgress)
          .innerJoin(t.lessons, eq(t.lessons.id, t.lessonProgress.lessonId))
          .where(and(eq(t.lessons.courseId, courseId), eq(t.lessonProgress.completed, true), sql`exists ${myEnrolment(t.lessonProgress.studentId)}`))
          .groupBy(t.lessonProgress.studentId),
        // Quiz and test average: the published (or saved) mark when there is one, else the auto-marked score.
        db
          .select({
            id: t.assessmentAttempts.studentId,
            pct: sql<number>`avg(100.0 * coalesce(${t.attemptGrades.finalScore}, ${t.assessmentAttempts.score}) / nullif(coalesce(${t.attemptGrades.finalMax}, ${t.assessmentAttempts.maxScore}), 0))`,
            n: count(),
          })
          .from(t.assessmentAttempts)
          .innerJoin(t.assessments, eq(t.assessments.id, t.assessmentAttempts.assessmentId))
          .leftJoin(t.attemptGrades, eq(t.attemptGrades.attemptId, t.assessmentAttempts.id))
          .where(and(eq(t.assessments.courseId, courseId), sql`exists ${myEnrolment(t.assessmentAttempts.studentId)}`))
          .groupBy(t.assessmentAttempts.studentId),
        db
          .select({ id: t.doubts.studentId, n: count() })
          .from(t.doubts)
          .where(and(eq(t.doubts.courseId, courseId), eq(t.doubts.teacherId, teacherId), eq(t.doubts.status, "open")))
          .groupBy(t.doubts.studentId),
        db
          .select({ id: t.submissions.studentId, n: count() })
          .from(t.submissions)
          .innerJoin(t.assignments, eq(t.assignments.id, t.submissions.assignmentId))
          .innerJoin(t.lessons, eq(t.lessons.id, t.assignments.lessonId))
          .where(and(eq(t.lessons.courseId, courseId), isNull(t.submissions.gradedAt), sql`exists ${myEnrolment(t.submissions.studentId)}`))
          .groupBy(t.submissions.studentId),
        db
          .select({ id: t.assessmentAttempts.studentId, n: count() })
          .from(t.assessmentAttempts)
          .innerJoin(t.assessments, eq(t.assessments.id, t.assessmentAttempts.assessmentId))
          .leftJoin(t.attemptGrades, eq(t.attemptGrades.attemptId, t.assessmentAttempts.id))
          .where(and(eq(t.assessments.courseId, courseId), isNull(t.attemptGrades.publishedAt), sql`exists ${myEnrolment(t.assessmentAttempts.studentId)}`))
          .groupBy(t.assessmentAttempts.studentId),
      ]);

  const by = <R extends { id: string }>(rows: R[]) => new Map(rows.map((r) => [r.id, r]));
  const P = by(progress), Q = by(quizzes), D = by(doubts), S = by(subs), A = by(attempts);
  const students: RosterStudent[] = studentRows.map((r) => ({
    ...r,
    // Phone-only accounts have a placeholder email; don't show it.
    email: r.email.endsWith("@phone.invalid") ? null : r.email,
    completed: P.get(r.id)?.n ?? 0,
    quizPercent: Q.get(r.id)?.pct == null ? null : Math.round(Number(Q.get(r.id)!.pct)),
    quizCount: Q.get(r.id)?.n ?? 0,
    // Only doubts routed to this teacher, i.e. from their batches.
    waitingDoubts: D.get(r.id)?.n ?? 0,
    toGrade: (S.get(r.id)?.n ?? 0) + (A.get(r.id)?.n ?? 0),
  }));

  return { batches: batchRows as RosterBatch[], students, lessons: lessonCount?.n ?? 0 };
}

/** Per course the teacher teaches: their students and the doubts waiting for them. */
export async function teacherCourseCounts(db: Db, teacherId: string) {
  const [students, doubts] = await Promise.all([
    db
      .select({ courseId: t.enrolments.courseId, n: count() })
      .from(t.enrolments)
      .innerJoin(t.batches, eq(t.batches.id, t.enrolments.batchId))
      .innerJoin(t.courseTeachers, and(eq(t.courseTeachers.courseId, t.batches.courseId), eq(t.courseTeachers.teacherId, t.batches.teacherId)))
      .where(eq(t.batches.teacherId, teacherId))
      .groupBy(t.enrolments.courseId),
    db
      .select({ courseId: t.doubts.courseId, n: count() })
      .from(t.doubts)
      .where(and(eq(t.doubts.teacherId, teacherId), eq(t.doubts.status, "open")))
      .groupBy(t.doubts.courseId),
  ]);
  return {
    students: new Map(students.map((r) => [r.courseId, r.n])),
    doubts: new Map(doubts.map((r) => [r.courseId, r.n])),
  };
}

/**
 * SQL condition: the row's student is in one of this teacher's batches of the
 * row's course (while they still teach it). For filtering work queues
 * (submissions, test attempts) to the teacher's own students.
 */
export function taughtBy(db: Db, teacherId: string, studentCol: AnyColumn, courseCol: AnyColumn) {
  const E = t.enrolments;
  const B = t.batches;
  return sql`exists ${db
    .select({ x: sql`1` })
    .from(E)
    .innerJoin(B, eq(B.id, E.batchId))
    .innerJoin(t.courseTeachers, and(eq(t.courseTeachers.courseId, B.courseId), eq(t.courseTeachers.teacherId, B.teacherId)))
    .where(and(eq(B.teacherId, teacherId), eq(E.studentId, studentCol), eq(E.courseId, courseCol)))}`;
}
