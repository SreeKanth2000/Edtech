import "server-only";
import { and, asc, desc, eq, exists, inArray, isNotNull, isNull, notExists, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { t } from "@/db";
import { canTakeAssessment, type Actor } from "@/lib/permissions";
import { releaseDueResults } from "@/lib/data/assessments";
import { buildPaper, paperDeadline, quizState, SUBMIT_GRACE_MS } from "@/lib/quiz-window";
import type { Item, Level, Subject } from "./content";
import { ArenaError, applyToProfile } from "./data";
import { gameById } from "./games";
import { norm } from "./judge";
import { PAIR_PROMPT } from "./mission-games";
import { PLAYABLE } from "./playable";
import { dayKey } from "./progress";
import { arenaLevel, arenaSubject } from "./topics";

/**
 * Teacher-posted games ("missions"). A mission is a published quiz with games attached. The student's
 * paper (their own question set, shuffled) is turned into game items WITHOUT the answers; every
 * answer is checked here against a key that never leaves the server, and the first answer to each
 * question counts. Finishing writes one graded attempt (Assignments + the teacher's Grading queue)
 * and the gamer profile. Results reach the student the same way as any quiz: after it closes.
 */

type Opt = { id: string; label: string };
type Key = Record<string, { q: string; a: string }>;

const A = t.assessments;
const R = t.arenaMissionRuns;

async function loadMission(db: Db, assessmentId: string) {
  return db
    .select({
      id: A.id,
      title: A.title,
      courseId: A.courseId,
      status: A.status,
      batchId: A.batchId,
      opensAt: A.opensAt,
      closesAt: A.closesAt,
      resultsReleasedAt: A.resultsReleasedAt,
      timeLimitMinutes: A.timeLimitMinutes,
      questionsPerStudent: A.questionsPerStudent,
      games: A.games,
      attemptsAllowed: A.attemptsAllowed,
      courseSubject: t.courses.subject,
      programmeId: t.offerings.programmeId,
    })
    .from(A)
    .innerJoin(t.courses, eq(t.courses.id, A.courseId))
    .leftJoin(t.offerings, eq(t.offerings.id, t.courses.offeringId))
    .where(eq(A.id, assessmentId))
    .get();
}

const finishedRuns = async (db: Db, assessmentId: string, studentId: string) =>
  Number(
    (await db
      .select({ n: sql<number>`count(*)` })
      .from(R)
      .where(and(eq(R.assessmentId, assessmentId), eq(R.studentId, studentId), isNotNull(R.finishedAt)))
      .get())?.n ?? 0,
  );

/** Starts one run of a mission game: the student's own paper as game items, answers kept here. */
export async function startMission(db: Db, actor: Actor, assessmentId: string, gameId: string, now = new Date()) {
  const m = await loadMission(db, assessmentId);
  if (!actor || actor.role !== "student" || !m || !m.games.length || !(await canTakeAssessment(db, actor, m))) throw new ArenaError("This mission isn't for you.");
  const game = gameById.get(gameId);
  if (!game || !m.games.includes(gameId) || !PLAYABLE.has(gameId)) throw new ArenaError("Your teacher didn't post this game for the mission.");
  const state = quizState(m, now);
  if (state === "upcoming") throw new ArenaError("This mission hasn't opened yet.");
  if (state !== "open") throw new ArenaError("This mission has closed.");
  const allowed = Math.max(1, m.attemptsAllowed ?? 1);
  if ((await finishedRuns(db, assessmentId, actor.id)) >= allowed) throw new ArenaError(allowed === 1 ? "You've already played this mission." : `You've used all ${allowed} attempts.`);

  // The student's own paper: same as the quiz (own question set and order, options shuffled).
  const P = t.assessmentPapers;
  const rows = await db.select().from(t.assessmentQuestions).where(eq(t.assessmentQuestions.assessmentId, assessmentId)).orderBy(asc(t.assessmentQuestions.position));
  let paper = await db.select().from(P).where(and(eq(P.assessmentId, assessmentId), eq(P.studentId, actor.id))).get();
  if (!paper) {
    const built = buildPaper(rows.map((q) => ({ id: q.id, prompt: q.prompt, type: q.type, options: (q.options as Opt[]) ?? [] })), m.questionsPerStudent);
    await db
      .insert(P)
      .values({ id: crypto.randomUUID(), assessmentId, studentId: actor.id, questionIds: built.questionIds, optionOrder: built.optionOrder, startedAt: now, deadlineAt: paperDeadline(m, now) })
      .onConflictDoNothing();
    paper = await db.select().from(P).where(and(eq(P.assessmentId, assessmentId), eq(P.studentId, actor.id))).get();
  }
  if (!paper) throw new ArenaError("Couldn't open your paper. Try again.");
  if (allowed === 1 && paper.deadlineAt && now.getTime() > paper.deadlineAt.getTime() + SUBMIT_GRACE_MS) throw new ArenaError("Your time for this mission is up.");

  const subject: Subject = arenaSubject(m.courseSubject) ?? "economics";
  const level: Level = arenaLevel(m.programmeId) ?? "igcse";
  const byId = new Map(rows.map((q) => [q.id, q]));
  const accepts = new Set(game.accepts);
  const key: Key = {};
  const items: Item[] = [];
  for (const qid of paper.questionIds) {
    const q = byId.get(qid);
    if (!q) continue;
    const all = (q.options as Opt[] | null) ?? [];
    const order = paper.optionOrder[qid];
    const opts = order ? order.map((id) => all.find((o) => o.id === id)).filter((o): o is Opt => Boolean(o)) : all;
    const right = all.find((o) => o.id === q.answer)?.label ?? "";
    const k = crypto.randomUUID().slice(0, 12);
    const base = { id: k, subject, levels: [level], topic: "", difficulty: 2 as const };
    const pair = q.type === "mcq" ? PAIR_PROMPT.exec(q.prompt.trim()) : null;
    if (q.type === "true_false" && accepts.has("tf")) {
      items.push({ ...base, type: "tf", statement: q.prompt, answer: false });
      key[k] = { q: qid, a: q.answer };
    } else if (q.type === "true_false" || q.type === "mcq") {
      if (pair && accepts.has("pair") && !accepts.has("mcq")) {
        items.push({ ...base, type: "pair", term: right, definition: pair[1] });
      } else if (accepts.has("mcq")) {
        // The answer index is unknown in the browser: the server checks it.
        items.push({ ...base, type: "mcq", q: q.prompt, options: opts.map((o) => o.label), answer: -1 });
      } else continue;
      key[k] = { q: qid, a: right };
    }
  }
  if (!items.length) throw new ArenaError("This mission has no questions this game can play.");
  const runId = crypto.randomUUID();
  await db.insert(R).values({ id: runId, assessmentId, studentId: actor.id, gameId, key, total: items.length, startedAt: now });
  return { runId, items, subject, level, title: m.title, attemptsLeft: allowed - (await finishedRuns(db, assessmentId, actor.id)) };
}

async function myRun(db: Db, actor: Actor, runId: string) {
  if (!actor) return null;
  return db.select().from(R).where(and(eq(R.id, runId), eq(R.studentId, actor.id))).get();
}

/** Checks one answer on the server. Only right or wrong comes back, never the right answer. */
export async function checkMissionAnswer(db: Db, actor: Actor, runId: string, playKey: string, given: string) {
  const run = await myRun(db, actor, runId);
  if (!run || run.finishedAt) throw new ArenaError("This round has ended.");
  const k = run.key[playKey];
  if (!k) return { correct: false, right: "" };
  let prev = run.answers[playKey];
  // One attempt: the first answer the student ever gave to this question counts, even in a round
  // they left, so leaving and starting again can't be used to find the right answers.
  if (prev === undefined) {
    const allowed = (await db.select({ n: A.attemptsAllowed }).from(A).where(eq(A.id, run.assessmentId)).get())?.n ?? 1;
    if (allowed <= 1) {
      const others = await db.select({ key: R.key, answers: R.answers, startedAt: R.startedAt }).from(R).where(and(eq(R.assessmentId, run.assessmentId), eq(R.studentId, run.studentId)));
      for (const o of others.sort((x, y) => x.startedAt.getTime() - y.startedAt.getTime())) {
        const hit = Object.entries(o.key).find(([pk, v]) => v.q === k.q && o.answers[pk] !== undefined);
        if (hit) {
          prev = o.answers[hit[0]];
          await db.update(R).set({ answers: { ...run.answers, [playKey]: prev }, correct: norm(prev) === norm(k.a) ? sql`${R.correct} + 1` : R.correct }).where(eq(R.id, runId));
          return { correct: norm(prev) === norm(k.a), right: "" };
        }
      }
    }
  }
  const answer = prev ?? String(given ?? "").slice(0, 500);
  const correct = norm(answer) === norm(k.a);
  // The first answer to each question counts; a repeat gets the same verdict and changes nothing.
  if (prev === undefined) {
    await db
      .update(R)
      .set({ answers: { ...run.answers, [playKey]: answer }, correct: correct ? sql`${R.correct} + 1` : R.correct })
      .where(eq(R.id, runId));
  }
  return { correct, right: "" };
}

/**
 * Ends a run: the grade comes from the answers checked here (unanswered questions score 0), not from
 * the browser. Writes the attempt (better score kept when more attempts are allowed) and the profile.
 */
export async function finishMission(
  db: Db,
  actor: Actor,
  runId: string,
  input: { score: number; durationMs: number; won?: boolean; tzOffset?: number },
  now = new Date(),
) {
  const run = await myRun(db, actor, runId);
  if (!actor || !run) throw new ArenaError("This round has ended.");
  if (run.finishedAt) throw new ArenaError("This round is already saved.");
  const claimed = await db.update(R).set({ finishedAt: now }).where(and(eq(R.id, runId), sql`${R.finishedAt} is null`)).returning({ id: R.id });
  if (!claimed.length) throw new ArenaError("This round is already saved.");
  const fresh = (await db.select().from(R).where(eq(R.id, runId)).get())!;
  const m = (await loadMission(db, run.assessmentId))!;

  const qids = [...new Set(Object.values(fresh.key).map((k) => k.q))];
  const questions = qids.length
    ? await db.select().from(t.assessmentQuestions).where(and(eq(t.assessmentQuestions.assessmentId, run.assessmentId), inArray(t.assessmentQuestions.id, qids)))
    : [];
  const byId = new Map(questions.map((q) => [q.id, q]));
  const answers: Record<string, string> = {};
  const questionMarks: Record<string, { marks: number; comment: string | null }> = {};
  let score = 0;
  let max = 0;
  for (const [playKey, k] of Object.entries(fresh.key)) {
    const q = byId.get(k.q);
    if (!q) continue;
    max += q.marks;
    const given = fresh.answers[playKey];
    if (given === undefined) continue;
    const opt = ((q.options as Opt[] | null) ?? []).find((o) => norm(o.label) === norm(given) || o.id === given);
    answers[q.id] = q.type === "true_false" ? (norm(given) === "true" ? "true" : norm(given) === "false" ? "false" : given) : (opt?.id ?? given);
    if (answers[q.id] === q.answer) score += q.marks;
  }
  for (const k of Object.values(fresh.key)) {
    const q = byId.get(k.q);
    if (!q || questionMarks[q.id]) continue;
    const right = answers[q.id] === q.answer;
    questionMarks[q.id] = { marks: right ? q.marks : 0, comment: answers[q.id] === undefined ? "Not answered." : right ? "Correct." : "Not correct." };
  }

  const AT = t.assessmentAttempts;
  const G = t.attemptGrades;
  const existing = await db.select({ id: AT.id, score: AT.score }).from(AT).where(and(eq(AT.assessmentId, run.assessmentId), eq(AT.studentId, actor.id))).get();
  // The mark goes to Assignments at once, marked from the answer key ("Marked by AI" until the teacher
  // confirms it); the corrected sheet follows the same release rules as a quiz.
  const grade = { questionMarks, finalScore: score, finalMax: max, teacherComment: null, gradedBy: null, gradedAt: now };
  let attemptId: string | null = null;
  if (!existing) {
    const id = crypto.randomUUID();
    const added = await db.insert(AT).values({ id, assessmentId: run.assessmentId, studentId: actor.id, answers, score, maxScore: max }).onConflictDoNothing().returning({ id: AT.id });
    if (added.length) attemptId = id;
  } else if (score > existing.score) {
    // A better later attempt replaces the grade, unless the teacher has already confirmed it.
    const graded = await db.select({ by: G.gradedBy }).from(G).where(eq(G.attemptId, existing.id)).get();
    if (!graded?.by) {
      await db.update(AT).set({ answers, score, maxScore: max, submittedAt: now }).where(eq(AT.id, existing.id));
      attemptId = existing.id;
    }
  }
  if (attemptId) {
    await db.insert(G).values({ attemptId, ...grade, publishedAt: null }).onConflictDoUpdate({ target: G.attemptId, set: grade, setWhere: isNull(G.gradedBy) });
    await releaseDueResults(db, now, run.assessmentId);
  }

  const tz = Math.max(-720, Math.min(840, Math.round(Number(input.tzOffset) || 0)));
  const result = await applyToProfile(db, actor.id, {
    gameId: run.gameId,
    subject: arenaSubject(m.courseSubject) ?? "economics",
    level: arenaLevel(m.programmeId),
    topic: null,
    mode: "mission",
    assessmentId: run.assessmentId,
    result: { correct: fresh.correct, total: fresh.total, score: Math.max(0, Math.round(Number(input.score) || 0)), durationMs: Number(input.durationMs) || 0, mode: "mission", won: Boolean(input.won) },
    topics: {},
    day: dayKey(now, tz),
  });
  return { ...result, marks: { score, max } };
}

export type MissionRow = {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  games: string[];
  opensAt: Date | null;
  closesAt: Date | null;
  state: ReturnType<typeof quizState>;
  played: number;
  allowed: number;
};

/** Every mission posted to this student's batches, across their courses, newest first. */
export async function studentMissions(db: Db, studentId: string, now = new Date()): Promise<MissionRow[]> {
  const courses = await db
    .select({ id: t.courses.id, title: t.courses.title })
    .from(t.enrolments)
    .innerJoin(t.courses, eq(t.courses.id, t.enrolments.courseId))
    .where(eq(t.enrolments.studentId, studentId));
  const out: MissionRow[] = [];
  for (const c of courses) {
    const rows = (await postedTo(db, studentId, c.id)).filter((a) => a.games.length > 0);
    for (const a of rows) {
      out.push({
        id: a.id,
        title: a.title,
        courseId: c.id,
        courseTitle: c.title,
        games: a.games.filter((g) => PLAYABLE.has(g)),
        opensAt: a.opensAt,
        closesAt: a.closesAt,
        state: quizState(a, now),
        played: await finishedRuns(db, a.id, studentId),
        allowed: Math.max(1, a.attemptsAllowed ?? 1),
      });
    }
  }
  return out;
}

/** Published quizzes posted to one of the student's batches in a course (same rule as Assignments). */
async function postedTo(db: Db, studentId: string, courseId: string) {
  const AB = t.assessmentBatches;
  const batchIds = (
    await db
      .select({ id: t.enrolments.batchId })
      .from(t.enrolments)
      .where(and(eq(t.enrolments.studentId, studentId), eq(t.enrolments.courseId, courseId), isNotNull(t.enrolments.batchId)))
  ).map((b) => b.id as string);
  const listed = db.select({ x: sql`1` }).from(AB).where(eq(AB.assessmentId, A.id));
  const forMe = batchIds.length
    ? or(
        exists(db.select({ x: sql`1` }).from(AB).where(and(eq(AB.assessmentId, A.id), inArray(AB.batchId, batchIds)))),
        and(notExists(listed), or(isNull(A.batchId), inArray(A.batchId, batchIds))),
      )
    : and(notExists(listed), isNull(A.batchId));
  return db
    .select({ id: A.id, title: A.title, status: A.status, opensAt: A.opensAt, closesAt: A.closesAt, resultsReleasedAt: A.resultsReleasedAt, games: A.games, attemptsAllowed: A.attemptsAllowed })
    .from(A)
    .where(and(eq(A.courseId, courseId), eq(A.status, "published"), forMe))
    .orderBy(desc(A.publishedAt));
}

/** Missions open now that the student hasn't played yet: the HUD and nav badge. */
export async function openMissionCount(db: Db, studentId: string, now = new Date()): Promise<number> {
  return (await studentMissions(db, studentId, now)).filter((m) => m.state === "open" && m.played === 0).length;
}
