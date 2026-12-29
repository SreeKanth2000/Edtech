import { and, desc, eq, gte, inArray, isNotNull, lte, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { t, type Db } from "@/db";
import { teacherCourseIds } from "@/lib/data/courses";
import { taughtBy } from "@/lib/data/roster";

export type HistoryFilters = {
  course?: string;
  batch?: string;
  /** A quiz/test (assessment id) or an assignment id. */
  item?: string;
  student?: string;
  /** Marked on or after this instant. */
  from?: Date | null;
  /** Marked on or before this instant. */
  to?: Date | null;
};

export type HistoryRow = {
  kind: "attempt" | "submission";
  id: string;
  href: string;
  studentId: string;
  studentName: string;
  courseId: string;
  courseTitle: string;
  batchId: string | null;
  batchName: string | null;
  itemId: string;
  itemTitle: string;
  /** "Quiz" / "Test" / "Assessment" / "Assignment". */
  itemType: string;
  submittedAt: Date;
  markedAt: Date | null;
  /** The mark the AI (or auto-marking) gave, before the teacher confirmed it. */
  aiScore: number | null;
  score: number;
  max: number;
  /** The teacher changed the AI's mark. */
  overridden: boolean;
  /** The student can see the corrected sheet / feedback. */
  released: boolean;
  comment: string | null;
};

const KIND_LABEL: Record<string, string> = { quiz: "Quiz", test: "Test", assessment: "Assessment" };

const sumMarks = (m: Record<string, { marks: number }> | null | undefined) =>
  m && Object.keys(m).length ? Object.values(m).reduce((s, x) => s + (Number(x.marks) || 0), 0) : null;

/**
 * Everything a teacher has already marked and confirmed, for the Grading queue's History tab: quiz,
 * test and assessment attempts they confirmed, and assignment submissions they graded. Only their own
 * batches' students, newest first, with the AI's mark beside the final one and whether the student
 * can see the result yet.
 */
export async function gradingHistory(db: Db, teacherId: string, f: HistoryFilters = {}, limit = 200): Promise<HistoryRow[]> {
  const all = await teacherCourseIds(db, teacherId);
  const courseIds = f.course ? all.filter((c) => c === f.course) : all;
  if (!courseIds.length) return [];
  const student = alias(t.profiles, "student_profile");

  const aWhere: SQL[] = [
    inArray(t.assessments.courseId, courseIds),
    isNotNull(t.attemptGrades.gradedBy),
    taughtBy(db, teacherId, t.assessmentAttempts.studentId, t.assessments.courseId),
  ];
  if (f.batch) aWhere.push(eq(t.enrolments.batchId, f.batch));
  if (f.item) aWhere.push(eq(t.assessments.id, f.item));
  if (f.student) aWhere.push(eq(t.assessmentAttempts.studentId, f.student));
  if (f.from) aWhere.push(gte(t.attemptGrades.gradedAt, f.from));
  if (f.to) aWhere.push(lte(t.attemptGrades.gradedAt, f.to));

  const sWhere: SQL[] = [
    inArray(t.lessons.courseId, courseIds),
    isNotNull(t.submissions.gradedAt),
    taughtBy(db, teacherId, t.submissions.studentId, t.lessons.courseId),
  ];
  if (f.batch) sWhere.push(eq(t.enrolments.batchId, f.batch));
  if (f.item) sWhere.push(eq(t.assignments.id, f.item));
  if (f.student) sWhere.push(eq(t.submissions.studentId, f.student));
  if (f.from) sWhere.push(gte(t.submissions.gradedAt, f.from));
  if (f.to) sWhere.push(lte(t.submissions.gradedAt, f.to));

  const [attempts, subs] = await Promise.all([
    db
      .select({
        id: t.assessmentAttempts.id,
        studentId: t.assessmentAttempts.studentId,
        studentName: student.fullName,
        courseId: t.assessments.courseId,
        courseTitle: t.courses.title,
        batchId: t.batches.id,
        batchName: t.batches.name,
        itemId: t.assessments.id,
        itemTitle: t.assessments.title,
        kind: t.assessments.kind,
        submittedAt: t.assessmentAttempts.submittedAt,
        autoScore: t.assessmentAttempts.score,
        autoMax: t.assessmentAttempts.maxScore,
        aiMarks: t.attemptAiReviews.marks,
        score: t.attemptGrades.finalScore,
        max: t.attemptGrades.finalMax,
        comment: t.attemptGrades.teacherComment,
        markedAt: t.attemptGrades.gradedAt,
        publishedAt: t.attemptGrades.publishedAt,
      })
      .from(t.assessmentAttempts)
      .innerJoin(t.assessments, eq(t.assessments.id, t.assessmentAttempts.assessmentId))
      .innerJoin(t.courses, eq(t.courses.id, t.assessments.courseId))
      .innerJoin(t.attemptGrades, eq(t.attemptGrades.attemptId, t.assessmentAttempts.id))
      .innerJoin(student, eq(student.id, t.assessmentAttempts.studentId))
      .leftJoin(t.attemptAiReviews, eq(t.attemptAiReviews.attemptId, t.assessmentAttempts.id))
      .leftJoin(t.enrolments, and(eq(t.enrolments.studentId, t.assessmentAttempts.studentId), eq(t.enrolments.courseId, t.assessments.courseId)))
      .leftJoin(t.batches, eq(t.batches.id, t.enrolments.batchId))
      .where(and(...aWhere))
      .orderBy(desc(t.attemptGrades.gradedAt))
      .limit(limit),
    db
      .select({
        id: t.submissions.id,
        studentId: t.submissions.studentId,
        studentName: student.fullName,
        courseId: t.lessons.courseId,
        courseTitle: t.courses.title,
        batchId: t.batches.id,
        batchName: t.batches.name,
        itemId: t.assignments.id,
        lessonTitle: t.lessons.title,
        submittedAt: t.submissions.submittedAt,
        score: t.submissions.marks,
        max: t.assignments.maxMarks,
        comment: t.submissions.feedback,
        markedAt: t.submissions.gradedAt,
      })
      .from(t.submissions)
      .innerJoin(t.assignments, eq(t.assignments.id, t.submissions.assignmentId))
      .innerJoin(t.lessons, eq(t.lessons.id, t.assignments.lessonId))
      .innerJoin(t.courses, eq(t.courses.id, t.lessons.courseId))
      .innerJoin(student, eq(student.id, t.submissions.studentId))
      .leftJoin(t.enrolments, and(eq(t.enrolments.studentId, t.submissions.studentId), eq(t.enrolments.courseId, t.lessons.courseId)))
      .leftJoin(t.batches, eq(t.batches.id, t.enrolments.batchId))
      .where(and(...sWhere))
      .orderBy(desc(t.submissions.gradedAt))
      .limit(limit),
  ]);

  const rows: HistoryRow[] = [
    ...attempts.map((r): HistoryRow => {
      // The mark before the teacher confirmed it: the AI's per-question marks for written answers,
      // otherwise the automatic mark for multiple choice.
      const ai = sumMarks(r.aiMarks) ?? (r.autoScore != null ? Number(r.autoScore) : null);
      const score = Number(r.score);
      return {
        kind: "attempt",
        id: r.id,
        href: `/teach/courses/${r.courseId}/quizzes/${r.itemId}/attempts/${r.id}`,
        studentId: r.studentId,
        studentName: r.studentName || "Student",
        courseId: r.courseId,
        courseTitle: r.courseTitle,
        batchId: r.batchId,
        batchName: r.batchName,
        itemId: r.itemId,
        itemTitle: r.itemTitle,
        itemType: KIND_LABEL[r.kind] ?? "Quiz",
        submittedAt: r.submittedAt,
        markedAt: r.markedAt,
        aiScore: ai,
        score,
        max: Number(r.max),
        overridden: ai != null && Math.abs(ai - score) > 1e-9,
        released: r.publishedAt != null,
        comment: r.comment,
      };
    }),
    ...subs.map((r): HistoryRow => ({
      kind: "submission",
      id: r.id,
      href: `/api/submissions/${r.id}/download`,
      studentId: r.studentId,
      studentName: r.studentName || "Student",
      courseId: r.courseId,
      courseTitle: r.courseTitle,
      batchId: r.batchId,
      batchName: r.batchName,
      itemId: r.itemId,
      itemTitle: `Assignment: ${r.lessonTitle}`,
      itemType: "Assignment",
      submittedAt: r.submittedAt,
      markedAt: r.markedAt,
      aiScore: null,
      score: Number(r.score ?? 0),
      max: Number(r.max),
      overridden: false,
      // A graded assignment's mark and feedback show to the student straight away.
      released: true,
      comment: r.comment,
    })),
  ];
  return rows.sort((a, b) => (b.markedAt?.getTime() ?? 0) - (a.markedAt?.getTime() ?? 0)).slice(0, limit);
}
