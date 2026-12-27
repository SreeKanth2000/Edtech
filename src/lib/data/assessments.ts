import "server-only";
import { and, asc as ascOrder, desc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { canSeeAnswerKey, canTakeAssessment, hasAttempted, toPaperQuestion, type Actor } from "@/lib/permissions";
import type { Db } from "@/db";
import { t } from "@/db";

/**
 * The assessments a student may see in a course ("students read available"):
 * published ones for everyone or for their batch in the course, plus any they have
 * already taken. Callers have checked the student is enrolled.
 */
export async function studentAssessments(db: Db, studentId: string, courseId: string) {
  const A = t.assessments;
  const [batches, attempted] = await Promise.all([
    db
      .select({ id: t.enrolments.batchId })
      .from(t.enrolments)
      .where(and(eq(t.enrolments.studentId, studentId), eq(t.enrolments.courseId, courseId), isNotNull(t.enrolments.batchId))),
    db.select({ id: t.assessmentAttempts.assessmentId }).from(t.assessmentAttempts).where(eq(t.assessmentAttempts.studentId, studentId)),
  ]);
  const batchIds = batches.map((b) => b.id as string);
  const takenIds = attempted.map((a) => a.id);
  return db
    .select({ id: A.id, title: A.title, kind: A.kind, batch_id: A.batchId, chapter: { title: t.chapters.title } })
    .from(A)
    .innerJoin(t.chapters, eq(t.chapters.id, A.chapterId))
    .where(
      and(
        eq(A.courseId, courseId),
        or(
          and(eq(A.status, "published"), batchIds.length ? or(isNull(A.batchId), inArray(A.batchId, batchIds)) : isNull(A.batchId)),
          takenIds.length ? inArray(A.id, takenIds) : undefined,
        ),
      ),
    )
    .orderBy(desc(A.publishedAt));
}

/**
 * A student's attempts with their grade, but the grade only once published
 * (the old RLS "staff or published" on attempt_grades).
 */
export async function studentAttemptsWithPublishedGrades(db: Db, studentId: string) {
  const rows = await db
    .select({
      assessment_id: t.assessmentAttempts.assessmentId,
      attempt_id: t.assessmentAttempts.id,
      final_score: t.attemptGrades.finalScore,
      final_max: t.attemptGrades.finalMax,
      published_at: t.attemptGrades.publishedAt,
    })
    .from(t.assessmentAttempts)
    .leftJoin(t.attemptGrades, eq(t.attemptGrades.attemptId, t.assessmentAttempts.id))
    .where(eq(t.assessmentAttempts.studentId, studentId));
  return rows.map((r) => ({
    assessment_id: r.assessment_id,
    attempt_id: r.attempt_id,
    grade: r.published_at ? { final_score: r.final_score!, final_max: r.final_max!, published_at: r.published_at } : null,
  }));
}

// ───────────── Papers, submission, answer key ─────────────


async function loadAssessment(db: Db, assessmentId: string) {
  return db
    .select({ id: t.assessments.id, courseId: t.assessments.courseId, status: t.assessments.status, batchId: t.assessments.batchId })
    .from(t.assessments)
    .where(eq(t.assessments.id, assessmentId))
    .get();
}

/**
 * assessment_paper: the questions WITHOUT answers or explanations, only for
 * someone who may take it. This is the only way a student gets questions
 * before their result is published.
 */
export async function assessmentPaper(db: Db, actor: Actor, assessmentId: string) {
  const a = await loadAssessment(db, assessmentId);
  // Also after their attempt, so a student can read back their own answers with their marks.
  if (!a || !((await canTakeAssessment(db, actor, a)) || (await hasAttempted(db, actor, a.id)))) return [];
  const rows = await db
    .select()
    .from(t.assessmentQuestions)
    .where(eq(t.assessmentQuestions.assessmentId, assessmentId))
    .orderBy(ascOrder(t.assessmentQuestions.position));
  return rows.map(toPaperQuestion);
}

/** The full key (answers + explanations): the course's teachers and admins only, never students. */
export async function answerKey(db: Db, actor: Actor, assessmentId: string) {
  const a = await loadAssessment(db, assessmentId);
  if (!a || !(await canSeeAnswerKey(db, actor, a))) return null;
  const Q = t.assessmentQuestions;
  return db
    .select({ id: Q.id, type: Q.type, prompt: Q.prompt, options: Q.options, answer: Q.answer, explanation: Q.explanation, marks: Q.marks })
    .from(Q)
    .where(eq(Q.assessmentId, assessmentId))
    .orderBy(ascOrder(Q.position));
}

export class SubmitError extends Error {}

/**
 * submit_assessment: one attempt per student, scored on the server. Short
 * answers are left out of the automatic score (the teacher marks them).
 * The attempt and its uploaded pages are written together.
 */
export async function submitAttempt(
  db: Db,
  actor: Actor,
  assessmentId: string,
  answers: Record<string, string>,
  files: { storage_path: string; file_name: string; content_type: string; size_bytes: number }[],
): Promise<string> {
  const a = await loadAssessment(db, assessmentId);
  if (!actor || !a || !(await canTakeAssessment(db, actor, a))) throw new SubmitError("This assessment is not available to you");
  if (await hasAttempted(db, actor, assessmentId)) throw new SubmitError("You have already submitted this assessment");

  const questions = await db
    .select({ id: t.assessmentQuestions.id, type: t.assessmentQuestions.type, answer: t.assessmentQuestions.answer, marks: t.assessmentQuestions.marks })
    .from(t.assessmentQuestions)
    .where(eq(t.assessmentQuestions.assessmentId, assessmentId));
  let score = 0;
  let max = 0;
  for (const q of questions) {
    if (q.type === "short_answer") continue;
    max += q.marks;
    if (answers[q.id] === q.answer) score += q.marks;
  }

  const attemptId = crypto.randomUUID();
  try {
    await db.batch([
      db.insert(t.assessmentAttempts).values({ id: attemptId, assessmentId, studentId: actor.id, answers, score, maxScore: max }),
      ...files.map((f) =>
        db.insert(t.assessmentAttemptFiles).values({
          attemptId,
          storagePath: f.storage_path,
          fileName: f.file_name,
          contentType: f.content_type,
          sizeBytes: f.size_bytes,
        }),
      ),
    ]);
  } catch (err) {
    // The unique (assessment, student) index stops a double submit racing past the check above.
    if (String(err).includes("UNIQUE")) throw new SubmitError("You have already submitted this assessment");
    throw err;
  }
  return attemptId;
}

/**
 * Every quiz, test and assessment shared with this student, across their
 * enrolled courses, with their attempt and (once published) its grade: the
 * student's Assignments list. Same visibility rule as studentAssessments.
 */
export async function studentAssessmentOverview(db: Db, studentId: string) {
  const courses = await db
    .select({ id: t.courses.id, slug: t.courses.slug, title: t.courses.title })
    .from(t.enrolments)
    .innerJoin(t.courses, eq(t.courses.id, t.enrolments.courseId))
    .where(eq(t.enrolments.studentId, studentId));
  if (courses.length === 0) return [];
  const [lists, attempts] = await Promise.all([
    Promise.all(courses.map((c) => studentAssessments(db, studentId, c.id).then((rows) => rows.map((a) => ({ ...a, course: c }))))),
    db
      .select({
        assessmentId: t.assessmentAttempts.assessmentId,
        attemptId: t.assessmentAttempts.id,
        submittedAt: t.assessmentAttempts.submittedAt,
        finalScore: t.attemptGrades.finalScore,
        finalMax: t.attemptGrades.finalMax,
        teacherComment: t.attemptGrades.teacherComment,
        gradedBy: t.attemptGrades.gradedBy,
        publishedAt: t.attemptGrades.publishedAt,
      })
      .from(t.assessmentAttempts)
      .leftJoin(t.attemptGrades, eq(t.attemptGrades.attemptId, t.assessmentAttempts.id))
      .where(eq(t.assessmentAttempts.studentId, studentId)),
  ]);
  const byAssessment = new Map(attempts.map((a) => [a.assessmentId, a]));
  return lists.flat().map((a) => {
    const at = byAssessment.get(a.id);
    return {
      id: a.id,
      title: a.title,
      kind: a.kind,
      chapter: a.chapter?.title ?? null,
      course: a.course,
      submittedAt: at?.submittedAt ?? null,
      // Only a published grade reaches the student (canReadGrade).
      grade:
        at?.publishedAt && at.finalScore != null
          ? { score: at.finalScore, max: at.finalMax ?? 0, comment: at.teacherComment, byTeacher: at.gradedBy != null }
          : null,
    };
  });
}
