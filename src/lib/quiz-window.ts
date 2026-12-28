import { parseInstant } from "@/lib/dates";
/**
 * When a published quiz, test or assessment can be taken, and each student's own paper. Pure:
 * no database, so it is shared by the server and the tests.
 */

export type QuizTimes = {
  status: string;
  opensAt: Date | null;
  closesAt: Date | null;
  resultsReleasedAt?: Date | null;
};

export type QuizState = "draft" | "upcoming" | "open" | "closed";

/** A few seconds' grace for a submit that was on its way when time ran out. */
export const SUBMIT_GRACE_MS = 90_000;

export function quizState(a: QuizTimes, now: Date): QuizState {
  if (a.status !== "published") return "draft";
  if (a.opensAt && now < a.opensAt) return "upcoming";
  if (a.closesAt && now >= a.closesAt) return "closed";
  return "open";
}

/** Results reach students once the quiz has closed for everyone, or the teacher released them early. */
export function resultsDue(a: QuizTimes, now: Date): boolean {
  return Boolean(a.resultsReleasedAt) || closedForAll(a.closesAt, now);
}

/**
 * Closed for everyone: past the close time plus the submit grace, so no late submission can still
 * come in once corrected sheets are out.
 */
export function closedForAll(closesAt: Date | null, now: Date): boolean {
  return Boolean(closesAt && now.getTime() >= closesAt.getTime() + SUBMIT_GRACE_MS);
}

/** A student's deadline: the time limit from when they start, never later than the close time. */
export function paperDeadline(a: { closesAt: Date | null; timeLimitMinutes: number | null }, startedAt: Date): Date | null {
  const byLimit = a.timeLimitMinutes ? new Date(startedAt.getTime() + a.timeLimitMinutes * 60_000) : null;
  if (byLimit && a.closesAt) return byLimit < a.closesAt ? byLimit : a.closesAt;
  return byLimit ?? a.closesAt;
}

/** "1(a)\n…" → "1": parts of one written question stay together and in order. */
export function partGroup(prompt: string, id: string): string {
  const m = /^(\d+)(?:\([a-z]{1,3}\))?\n/.exec(prompt);
  return m ? `q${m[1]}` : `id:${id}`;
}

/** Renumbers a part's label for the student's own order: "3(b)\n…" with group 1 → "1(b)\n…". */
export function relabel(prompt: string, n: number): string {
  return prompt.replace(/^(\d+)((?:\([a-z]{1,3}\))?)\n/, `${n}$2\n`);
}

type Q = { id: string; prompt: string; type: string; options: { id: string }[] };

/** A small seeded random generator, so a test can repeat a shuffle. */
export function seededRandom(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function shuffle<T>(xs: T[], rnd: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * One student's paper: the questions (or whole multi-part questions) in a shuffled order, a random
 * subset when the teacher set "questions per student" and the pool is bigger, and each multiple-choice
 * question's options shuffled. Option ids don't change, so marking is unaffected.
 */
export function buildPaper(questions: Q[], perStudent: number | null, rnd: () => number = Math.random) {
  const groups = new Map<string, Q[]>();
  for (const q of questions) {
    const g = partGroup(q.prompt, q.id);
    groups.set(g, [...(groups.get(g) ?? []), q]);
  }
  let picked = shuffle([...groups.values()], rnd);
  if (perStudent && perStudent > 0) {
    // Count whole questions: a written question's parts come as one.
    const keep: Q[][] = [];
    let n = 0;
    for (const g of picked) {
      if (n >= perStudent) break;
      keep.push(g);
      n += 1;
    }
    picked = keep;
  }
  const questionIds = picked.flat().map((q) => q.id);
  const optionOrder: Record<string, string[]> = {};
  for (const q of picked.flat()) {
    if (q.type !== "short_answer" && q.options.length > 1) optionOrder[q.id] = shuffle(q.options.map((o) => o.id), rnd);
  }
  return { questionIds, optionOrder };
}

/** How many whole questions a set has (multi-part written questions count once). */
export function wholeQuestions(questions: { id: string; prompt: string }[]): number {
  return new Set(questions.map((q) => partGroup(q.prompt, q.id))).size;
}

export type PublishInput = {
  batchIds: string[];
  /** ISO date-times from the teacher's own clock. */
  opensAt: string;
  closesAt: string;
  timeLimitMinutes: number | null;
  questionsPerStudent: number | null;
  /** Post as a Brain Arena game (a mission): the games students can play it as. Empty or left out: a quiz. */
  games?: string[];
  /** A mission's attempts (1–3; the best is kept). Quizzes always have one. */
  attemptsAllowed?: number | null;
};

/** Checks what the teacher chose when publishing; returns the cleaned values or a plain-English problem. */
export function checkPublishInput(input: PublishInput, totalQuestions: number, now: Date) {
  const batchIds = [...new Set((input.batchIds ?? []).filter((b) => typeof b === "string" && b))];
  if (!batchIds.length) return { ok: false as const, error: "Choose at least one batch." };
  // Sent as UTC by the form; a time without a zone is read as India time, never as UTC.
  const opensAt = parseInstant(input.opensAt) ?? new Date(NaN);
  const closesAt = parseInstant(input.closesAt) ?? new Date(NaN);
  if (Number.isNaN(opensAt.getTime()) || Number.isNaN(closesAt.getTime())) return { ok: false as const, error: "Choose when it opens and when it closes." };
  if (closesAt <= opensAt) return { ok: false as const, error: "The close time must be after the open time." };
  if (closesAt <= now) return { ok: false as const, error: "The close time has already passed." };
  const limit = input.timeLimitMinutes ? Math.round(Number(input.timeLimitMinutes)) : null;
  if (limit !== null && (!Number.isFinite(limit) || limit < 1 || limit > 600)) return { ok: false as const, error: "The time limit must be between 1 and 600 minutes." };
  const per = input.questionsPerStudent ? Math.round(Number(input.questionsPerStudent)) : null;
  if (per !== null && (!Number.isFinite(per) || per < 1)) return { ok: false as const, error: "Questions per student must be 1 or more." };
  if (!totalQuestions) return { ok: false as const, error: "Add at least one question before publishing." };
  return {
    ok: true as const,
    value: { batchIds, opensAt, closesAt, timeLimitMinutes: limit, questionsPerStudent: per && per < totalQuestions ? per : null },
  };
}
