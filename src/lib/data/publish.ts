import "server-only";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { t } from "@/db";
import { canPublishToBatches, type Actor } from "@/lib/permissions";
import { checkPublishInput, wholeQuestions, type PublishInput } from "@/lib/quiz-window";
import { missionBlocker, missionGameOptions } from "@/lib/arena/mission-games";

/**
 * Publishes a quiz, test or assessment to the batches the teacher chose, with its open and close
 * times, optional time limit and optional questions per student. Used by the quiz builder and the
 * course chat, so both behave the same.
 */
export async function publishAssessmentTo(db: Db, actor: Actor, courseId: string, assessmentId: string, input: PublishInput) {
  const a = await db.select({ id: t.assessments.id }).from(t.assessments).where(and(eq(t.assessments.id, assessmentId), eq(t.assessments.courseId, courseId))).get();
  if (!a) return { ok: false as const, error: "Assessment not found." };
  const questions = await db
    .select({ id: t.assessmentQuestions.id, prompt: t.assessmentQuestions.prompt, type: t.assessmentQuestions.type, options: t.assessmentQuestions.options })
    .from(t.assessmentQuestions)
    .where(eq(t.assessmentQuestions.assessmentId, assessmentId));
  const checked = checkPublishInput(input, wholeQuestions(questions), new Date());
  if (!checked.ok) return checked;
  const v = checked.value;
  if (!(await canPublishToBatches(db, actor, { courseId, batchIds: v.batchIds }))) return { ok: false as const, error: "Choose batches of this course that you teach." };
  // Posted as a game: only games that fit these questions, chosen by plain rules (no AI).
  const wanted = [...new Set((input.games ?? []).filter((g) => typeof g === "string"))];
  let games: string[] = [];
  let attemptsAllowed: number | null = null;
  if (wanted.length) {
    const blocker = missionBlocker(questions);
    if (blocker) return { ok: false as const, error: blocker };
    const fits = new Set(missionGameOptions(questions).map((g) => g.id));
    games = wanted.filter((g) => fits.has(g));
    if (games.length !== wanted.length) return { ok: false as const, error: "One of the chosen games doesn't fit these questions." };
    const n = Math.round(Number(input.attemptsAllowed) || 1);
    attemptsAllowed = Math.min(3, Math.max(1, n));
  }
  await db.batch([
    db
      .update(t.assessments)
      .set({
        status: "published",
        publishedAt: new Date(),
        batchId: v.batchIds.length === 1 ? v.batchIds[0] : null,
        opensAt: v.opensAt,
        closesAt: v.closesAt,
        timeLimitMinutes: v.timeLimitMinutes,
        questionsPerStudent: v.questionsPerStudent,
        games,
        attemptsAllowed,
        resultsReleasedAt: null,
      })
      .where(eq(t.assessments.id, assessmentId)),
    db.delete(t.assessmentBatches).where(eq(t.assessmentBatches.assessmentId, assessmentId)),
    ...v.batchIds.map((batchId) => db.insert(t.assessmentBatches).values({ assessmentId, batchId })),
  ]);
  return { ok: true as const };
}

/** The batches of a course someone may publish to: their own (admins: all), named for the picker. */
export async function publishTargets(db: Db, actor: Actor, courseId: string) {
  const B = t.batches;
  const rows = await db.select({ id: B.id, name: B.name, teacherId: B.teacherId }).from(B).where(eq(B.courseId, courseId)).orderBy(B.name);
  return rows.filter((b) => actor?.role === "admin" || b.teacherId === actor?.id).map((b) => ({ id: b.id, name: b.name }));
}
