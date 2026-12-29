import "server-only";
import { and, asc as ascOrder, desc, eq, exists, inArray, isNotNull, isNull, lte, notExists, or, sql } from "drizzle-orm";
import { buildPaper, paperDeadline, quizState, relabel, SUBMIT_GRACE_MS, partGroup } from "@/lib/quiz-window";
import { canReleaseSheet, canSeeAnswerKey, canSeeCorrectedSheet, canTakeAssessment, hasAttempted, toPaperQuestion, type Actor } from "@/lib/permissions";
import type { Db } from "@/db";
import { t } from "@/db";

/**
 * The assessments a student may see in a course ("students read available"):
 * published ones for everyone or for their batch in the course, plus any they have
 * already taken. Callers have checked the student is enrolled.
 */
export async function studentAssessments(db: Db, studentId: string, courseId: string) {
  const A = t.assessments;
  const AB = t.assessmentBatches;
  const [batches, attempted] = await Promise.all([
    db
      .select({ id: t.enrolments.batchId })
      .from(t.enrolments)
      .where(and(eq(t.enrolments.studentId, studentId), eq(t.enrolments.courseId, courseId), isNotNull(t.enrolments.batchId))),
    db.select({ id: t.assessmentAttempts.assessmentId }).from(t.assessmentAttempts).where(eq(t.assessmentAttempts.studentId, studentId)),
  ]);
  const batchIds = batches.map((b) => b.id as string);
  const takenIds = attempted.map((a) => a.id);
  const listed = db.select({ x: sql`1` }).from(AB).where(eq(AB.assessmentId, A.id));
  // Published to one of the student's batches (assessment_batches); older quizzes with no list use their single batch.
  const forMe = batchIds.length
    ? or(
        exists(db.select({ x: sql`1` }).from(AB).where(and(eq(AB.assessmentId, A.id), inArray(AB.batchId, batchIds)))),
        and(notExists(listed), or(isNull(A.batchId), inArray(A.batchId, batchIds))),
      )
    : and(notExists(listed), isNull(A.batchId));
  return db
    .select({
      id: A.id,
      title: A.title,
      kind: A.kind,
      status: A.status,
      batch_id: A.batchId,
      opensAt: A.opensAt,
      closesAt: A.closesAt,
      timeLimitMinutes: A.timeLimitMinutes,
      resultsReleasedAt: A.resultsReleasedAt,
      games: A.games,
      attemptsAllowed: A.attemptsAllowed,
      chapter: { title: t.chapters.title },
    })
    .from(A)
    .innerJoin(t.chapters, eq(t.chapters.id, A.chapterId))
    .where(and(eq(A.courseId, courseId), or(and(eq(A.status, "published"), forMe), takenIds.length ? inArray(A.id, takenIds) : undefined)))
    .orderBy(desc(A.publishedAt));
}

/**
 * A student's attempts with their overall mark, as soon as it is marked (by the AI or the teacher).
 * released_at says whether their corrected sheet has been released yet.
 */
export async function studentAttemptsWithMarks(db: Db, studentId: string) {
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
    grade: r.final_score != null ? { final_score: r.final_score, final_max: r.final_max ?? 0, released_at: r.published_at } : null,
  }));
}

// ───────────── Papers, submission, answer key ─────────────


async function loadAssessment(db: Db, assessmentId: string) {
  return db
    .select({
      id: t.assessments.id,
      courseId: t.assessments.courseId,
      status: t.assessments.status,
      batchId: t.assessments.batchId,
      opensAt: t.assessments.opensAt,
      closesAt: t.assessments.closesAt,
      timeLimitMinutes: t.assessments.timeLimitMinutes,
      questionsPerStudent: t.assessments.questionsPerStudent,
      resultsReleasedAt: t.assessments.resultsReleasedAt,
      games: t.assessments.games,
    })
    .from(t.assessments)
    .where(eq(t.assessments.id, assessmentId))
    .get();
}

/** The question ids on a student's own paper, in their order (null: no paper, so every question). */
export async function paperQuestionIds(db: Db, assessmentId: string, studentId: string): Promise<string[] | null> {
  const p = await db
    .select({ ids: t.assessmentPapers.questionIds })
    .from(t.assessmentPapers)
    .where(and(eq(t.assessmentPapers.assessmentId, assessmentId), eq(t.assessmentPapers.studentId, studentId)))
    .get();
  return p?.ids ?? null;
}

/**
 * Starts (or reopens) a student's own paper while the quiz is open: their own question set and
 * order, each question's options shuffled, and their deadline. Returns null when they may not
 * take it now (not for them, not open, or already submitted).
 */
export async function startPaper(db: Db, actor: Actor, assessmentId: string, now = new Date()) {
  const a = await loadAssessment(db, assessmentId);
  if (!actor || !a || !(await canTakeAssessment(db, actor, a)) || (await hasAttempted(db, actor, assessmentId))) return null;
  // A mission is played in Brain Arena, where its answers are checked one by one.
  if (a.games.length || quizState(a, now) !== "open") return null;
  const P = t.assessmentPapers;
  const rows = await db.select().from(t.assessmentQuestions).where(eq(t.assessmentQuestions.assessmentId, assessmentId)).orderBy(ascOrder(t.assessmentQuestions.position));
  let paper = await db.select().from(P).where(and(eq(P.assessmentId, assessmentId), eq(P.studentId, actor.id))).get();
  if (!paper) {
    const built = buildPaper(rows.map((q) => ({ id: q.id, prompt: q.prompt, type: q.type, options: (q.options as { id: string }[]) ?? [] })), a.questionsPerStudent);
    const values = { id: crypto.randomUUID(), assessmentId, studentId: actor.id, questionIds: built.questionIds, optionOrder: built.optionOrder, startedAt: now, deadlineAt: paperDeadline(a, now) };
    await db.insert(P).values(values).onConflictDoNothing();
    paper = await db.select().from(P).where(and(eq(P.assessmentId, assessmentId), eq(P.studentId, actor.id))).get();
  }
  if (!paper) return null;
  // The earlier of the student's own deadline and the close time now (a teacher may have moved it).
  const deadline = paper.deadlineAt && a.closesAt ? (paper.deadlineAt < a.closesAt ? paper.deadlineAt : a.closesAt) : (paper.deadlineAt ?? a.closesAt);
  if (deadline && now.getTime() > deadline.getTime() + SUBMIT_GRACE_MS) return null;
  const byId = new Map(rows.map((q) => [q.id, q]));
  const groups: string[] = [];
  const questions = paper.questionIds.flatMap((id) => {
    const q = byId.get(id);
    if (!q) return [];
    const g = partGroup(q.prompt, q.id);
    if (!groups.includes(g)) groups.push(g);
    const pq = toPaperQuestion(q);
    const order = paper!.optionOrder[id];
    type Opt = { id: string; label: string };
    const all = (pq.options as Opt[] | null) ?? [];
    const options = order ? order.map((oid) => all.find((o) => o.id === oid)).filter((o): o is Opt => Boolean(o)) : all;
    return [{ ...pq, prompt: relabel(pq.prompt, groups.indexOf(g) + 1), options }];
  });
  return { questions, deadlineAt: deadline, closesAt: a.closesAt, startedAt: paper.startedAt };
}

/**
 * Marks the corrected sheets that are now due as released (attempt_grades.published_at): the
 * assessment has closed, its results were released to everyone, or the teacher released it for the
 * student's batch. Teacher confirmation is not needed: an AI mark is released as it stands, and the
 * teacher can still change it afterwards. Students' access is checked again on every read
 * (canSeeCorrectedSheet); this column keeps lists and badges quick.
 */
export async function releaseDueResults(db: Db, now = new Date(), assessmentId?: string) {
  const G = t.attemptGrades;
  const AT = t.assessmentAttempts;
  const A = t.assessments;
  const AB = t.assessmentBatches;
  const batchReleased = exists(
    db
      .select({ x: sql`1` })
      .from(AB)
      .innerJoin(t.enrolments, eq(t.enrolments.batchId, AB.batchId))
      .where(and(eq(AB.assessmentId, A.id), isNotNull(AB.releasedAt), eq(t.enrolments.studentId, AT.studentId), eq(t.enrolments.courseId, A.courseId))),
  );
  const due = db
    .select({ id: AT.id })
    .from(AT)
    .innerJoin(A, eq(A.id, AT.assessmentId))
    .where(and(assessmentId ? eq(A.id, assessmentId) : undefined, or(lte(A.closesAt, new Date(now.getTime() - SUBMIT_GRACE_MS)), isNotNull(A.resultsReleasedAt), batchReleased)));
  await db.update(G).set({ publishedAt: now }).where(and(isNull(G.publishedAt), or(inArray(G.attemptId, due), isNotNull(G.sheetReleasedAt))));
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

/**
 * One student's corrected sheet: the questions on their paper with the correct answer, mark scheme
 * and reason for each. Null unless the caller may see it (canSeeCorrectedSheet): for the student,
 * only after release. The marks and feedback themselves are in attempt_grades.
 */
export async function correctedSheet(db: Db, actor: Actor, assessmentId: string, studentId: string, now = new Date()) {
  const a = await loadAssessment(db, assessmentId);
  if (!a || !(await canSeeCorrectedSheet(db, actor, a, studentId, now))) return null;
  const Q = t.assessmentQuestions;
  const rows = await db
    .select({ id: Q.id, type: Q.type, prompt: Q.prompt, options: Q.options, answer: Q.answer, explanation: Q.explanation, marks: Q.marks })
    .from(Q)
    .where(eq(Q.assessmentId, assessmentId))
    .orderBy(ascOrder(Q.position));
  const own = await paperQuestionIds(db, assessmentId, studentId);
  return own ? own.flatMap((id) => rows.filter((q) => q.id === id)) : rows;
}

/**
 * "Release corrected sheet" for the given batches of an assessment it was posted to (only batches the
 * caller may release: canReleaseSheet). Their students see their corrected sheets from now on, even
 * before it closes. Marks the teacher hasn't confirmed are released as marked and can still be
 * changed. Returns the batches released.
 */
export async function releaseSheetForBatches(db: Db, actor: Actor, assessmentId: string, batchIds: string[], now = new Date()) {
  const a = await loadAssessment(db, assessmentId);
  if (!a) return [];
  const AB = t.assessmentBatches;
  const posted = await db.select({ batchId: AB.batchId }).from(AB).where(eq(AB.assessmentId, assessmentId));
  const released: string[] = [];
  for (const batchId of [...new Set(batchIds)]) {
    if (!posted.some((p) => p.batchId === batchId)) continue;
    if (!(await canReleaseSheet(db, actor, { courseId: a.courseId, batchId }))) continue;
    await db.update(AB).set({ releasedAt: now }).where(and(eq(AB.assessmentId, assessmentId), eq(AB.batchId, batchId), isNull(AB.releasedAt)));
    released.push(batchId);
  }
  if (released.length) await releaseDueResults(db, now, assessmentId);
  return released;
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
  if (a.games.length) throw new SubmitError("Play this one in Brain Arena: it's a game your teacher set.");
  if (await hasAttempted(db, actor, assessmentId)) throw new SubmitError("You have already submitted this assessment");
  const now = new Date();
  const paper = await db
    .select()
    .from(t.assessmentPapers)
    .where(and(eq(t.assessmentPapers.assessmentId, assessmentId), eq(t.assessmentPapers.studentId, actor.id)))
    .get();
  if (!paper) throw new SubmitError("Open the quiz first to get your paper.");
  // The earlier of the student's own deadline and the close time now (a teacher may have moved it).
  const ends = [paper.deadlineAt, a.closesAt].filter((d): d is Date => d != null).map((d) => d.getTime());
  const latest = ends.length ? Math.min(...ends) : undefined;
  if (a.opensAt && now < a.opensAt) throw new SubmitError("This quiz hasn't opened yet.");
  if (latest && now.getTime() > latest + SUBMIT_GRACE_MS) throw new SubmitError("Time is up: this quiz can't be submitted any more.");

  // Only the questions on this student's own paper count.
  const mine = new Set(paper.questionIds);
  const questions = (
    await db
      .select({ id: t.assessmentQuestions.id, type: t.assessmentQuestions.type, answer: t.assessmentQuestions.answer, marks: t.assessmentQuestions.marks })
      .from(t.assessmentQuestions)
      .where(eq(t.assessmentQuestions.assessmentId, assessmentId))
  ).filter((q) => mine.has(q.id));
  answers = Object.fromEntries(Object.entries(answers).filter(([k]) => mine.has(k)));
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
      games: a.games,
      chapter: a.chapter?.title ?? null,
      course: a.course,
      state: quizState(a, new Date()),
      opensAt: a.opensAt,
      closesAt: a.closesAt,
      timeLimitMinutes: a.timeLimitMinutes,
      submittedAt: at?.submittedAt ?? null,
      // The overall mark as soon as it is marked; the comment only with the corrected sheet (canReadGrade).
      grade:
        at?.finalScore != null
          ? { score: at.finalScore, max: at.finalMax ?? 0, comment: at.publishedAt ? at.teacherComment : null, byTeacher: at.gradedBy != null, released: at.publishedAt != null }
          : null,
    };
  });
}
