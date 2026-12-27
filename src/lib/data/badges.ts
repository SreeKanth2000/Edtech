import "server-only";
import { and, count, eq, gt, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { t, type Db } from "@/db";
import { quizState } from "@/lib/quiz-window";
import { studentAssessments } from "./assessments";
import { taughtBy } from "./roster";

/*
 * The counts on the alert badges: what needs a teacher's attention, and what's new for a student.
 * "New" for a student means newer than the last time they opened that page (seen_marks).
 */

/** Records that someone has looked at a page now, so its "new" badge clears. */
export async function markSeen(db: Db, profileId: string, key: string, now = new Date()) {
  await db
    .insert(t.seenMarks)
    .values({ profileId, key, seenAt: now })
    .onConflictDoUpdate({ target: [t.seenMarks.profileId, t.seenMarks.key], set: { seenAt: now } });
}

async function seenAt(db: Db, profileId: string, keys: string[]) {
  if (!keys.length) return new Map<string, Date>();
  const rows = await db
    .select({ key: t.seenMarks.key, at: t.seenMarks.seenAt })
    .from(t.seenMarks)
    .where(and(eq(t.seenMarks.profileId, profileId), inArray(t.seenMarks.key, keys)));
  return new Map(rows.map((r) => [r.key, r.at]));
}

/** Teacher sidebar: work waiting in the grading queue, unanswered doubts, and students in their batches. */
export async function teacherNavCounts(db: Db, teacherId: string) {
  const mine = db.select({ id: t.courseTeachers.courseId }).from(t.courseTeachers).where(eq(t.courseTeachers.teacherId, teacherId));
  const [attempts, subs, doubts, students] = await Promise.all([
    db
      .select({ n: count() })
      .from(t.assessmentAttempts)
      .innerJoin(t.assessments, eq(t.assessments.id, t.assessmentAttempts.assessmentId))
      .leftJoin(t.attemptGrades, eq(t.attemptGrades.attemptId, t.assessmentAttempts.id))
      .where(and(inArray(t.assessments.courseId, mine), isNull(t.attemptGrades.gradedBy), taughtBy(db, teacherId, t.assessmentAttempts.studentId, t.assessments.courseId)))
      .get(),
    db
      .select({ n: count() })
      .from(t.submissions)
      .innerJoin(t.assignments, eq(t.assignments.id, t.submissions.assignmentId))
      .innerJoin(t.lessons, eq(t.lessons.id, t.assignments.lessonId))
      .where(and(isNull(t.submissions.gradedAt), inArray(t.lessons.courseId, mine), taughtBy(db, teacherId, t.submissions.studentId, t.lessons.courseId)))
      .get(),
    db
      .select({ n: count() })
      .from(t.doubts)
      .where(and(eq(t.doubts.status, "open"), eq(t.doubts.teacherId, teacherId), inArray(t.doubts.courseId, mine)))
      .get(),
    db
      .select({ n: sql<number>`count(distinct ${t.enrolments.studentId})` })
      .from(t.enrolments)
      .innerJoin(t.batches, eq(t.batches.id, t.enrolments.batchId))
      .where(and(eq(t.batches.teacherId, teacherId), inArray(t.batches.courseId, mine)))
      .get(),
  ]);
  return {
    "/teach/grading": (attempts?.n ?? 0) + (subs?.n ?? 0),
    "/teach/doubts": doubts?.n ?? 0,
    "/teach/students": Number(students?.n ?? 0),
  };
}

/**
 * The course page tabs: items still waiting on the teacher. Quizzes counts unpublished quizzes and
 * quiz/test drafts not yet approved; the other tabs count saved drafts not yet approved or shared.
 */
export async function courseTabCounts(db: Db, teacherId: string, courseId: string) {
  const D = t.aiDrafts;
  const [drafts, quizzes] = await Promise.all([
    db
      .select({ tool: D.tool, n: count() })
      .from(D)
      .where(and(eq(D.courseId, courseId), eq(D.createdBy, teacherId), eq(D.status, "draft")))
      .groupBy(D.tool),
    db
      .select({ n: count() })
      .from(t.assessments)
      .where(and(eq(t.assessments.courseId, courseId), eq(t.assessments.status, "draft")))
      .get(),
  ]);
  const of = (tool: string) => drafts.find((d) => d.tool === tool)?.n ?? 0;
  return {
    quizzes: of("quiz") + of("test") + (quizzes?.n ?? 0),
    slides: of("slides"),
    flashcards: of("flashcards"),
    notes: of("notes"),
    lessonPlans: of("lesson_plan"),
  };
}

/** Student sidebar: quizzes and tests open now that they haven't done, and doubts with a new answer. */
export async function studentNavCounts(db: Db, studentId: string, now = new Date()) {
  const courses = await db.select({ id: t.enrolments.courseId }).from(t.enrolments).where(eq(t.enrolments.studentId, studentId));
  const [lists, taken, seen] = await Promise.all([
    Promise.all(courses.map((c) => studentAssessments(db, studentId, c.id))),
    db.select({ id: t.assessmentAttempts.assessmentId }).from(t.assessmentAttempts).where(eq(t.assessmentAttempts.studentId, studentId)),
    seenAt(db, studentId, ["doubts"]),
  ]);
  const done = new Set(taken.map((x) => x.id));
  const pending = lists.flat().filter((a) => !done.has(a.id) && quizState(a, now) === "open").length;

  // A doubt has a new answer when a teacher replied, or the AI answered, after they last opened Doubts.
  const since = seen.get("doubts") ?? new Date(0);
  const R = t.doubtReplies;
  const answered = await db
    .select({ n: count() })
    .from(t.doubts)
    .where(
      and(
        eq(t.doubts.studentId, studentId),
        or(
          gt(t.doubts.aiAt, since),
          sql`exists (select 1 from ${R} where ${R.doubtId} = ${t.doubts.id} and ${R.authorId} <> ${studentId} and ${R.createdAt} > ${since.getTime()})`,
        ),
      ),
    )
    .get();
  return { "/learn/assignments": pending, "/learn/doubts": answered?.n ?? 0 };
}

/** New resources (and notes or flashcards) shared with the student's batch in each course since they last opened it. */
export async function newResourcesByCourse(db: Db, studentId: string, courseIds: string[]) {
  if (!courseIds.length) return new Map<string, number>();
  const seen = await seenAt(db, studentId, courseIds.map((id) => `course:${id}`));
  const E = t.enrolments;
  const S = t.courseResourceShares;
  const [files, studies] = await Promise.all([
    db
      .select({ courseId: E.courseId, at: S.createdAt })
      .from(S)
      .innerJoin(E, and(eq(E.batchId, S.batchId), eq(E.studentId, studentId)))
      .innerJoin(t.courseResources, eq(t.courseResources.id, S.resourceId))
      .where(and(eq(S.enabled, true), inArray(E.courseId, courseIds), notInArray(t.courseResources.status, ["uploading", "failed"]))),
    db
      .select({ courseId: t.aiDrafts.courseId, at: t.aiDrafts.publishedAt })
      .from(t.aiDrafts)
      .innerJoin(t.aiDraftBatches, eq(t.aiDraftBatches.draftId, t.aiDrafts.id))
      .innerJoin(E, and(eq(E.batchId, t.aiDraftBatches.batchId), eq(E.studentId, studentId), eq(E.courseId, t.aiDrafts.courseId)))
      .where(and(eq(t.aiDrafts.status, "published"), inArray(t.aiDrafts.tool, ["notes", "flashcards"]), inArray(t.aiDrafts.courseId, courseIds), ne(t.aiDrafts.createdBy, studentId))),
  ]);
  const out = new Map<string, number>();
  for (const r of [...files, ...studies]) {
    const since = seen.get(`course:${r.courseId}`) ?? new Date(0);
    if (r.at && r.at > since) out.set(r.courseId, (out.get(r.courseId) ?? 0) + 1);
  }
  return out;
}
