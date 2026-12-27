import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/*
 * Brain Arena missions: a teacher posts a quiz (or flashcards) as a game for chosen batches. Which
 * games fit is worked out from the questions without AI. Students in those batches play it; every
 * answer is checked on the server (the answer key never reaches the browser), the first answer to
 * each question counts, one attempt unless the teacher allows more. The mark goes to Assignments and
 * the Grading queue AND the gamer profile; free play goes to the profile only.
 */

let db: Db;
let close: () => void;
const current = { id: "tch", role: "teacher" as t.Role };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => current, requireRole: async () => current }));
vi.mock("@/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db")>()), getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("server-only", () => ({}));

const { missionGameOptions, missionBlocker, flashcardQuestions, missionContentTypes } = await import("@/lib/arena/mission-games");
const { publishAssessmentTo } = await import("@/lib/data/publish");
const { startMission, checkMissionAnswer, finishMission, studentMissions, openMissionCount } = await import("@/lib/arena/missions");
const { startPaper, submitAttempt } = await import("@/lib/data/assessments");
const { saveSession } = await import("@/lib/arena/data");
const { eq, and } = await import("drizzle-orm");

const HOUR = 3_600_000;
const win = (batchIds: string[], extra: Record<string, unknown> = {}) => ({
  batchIds,
  opensAt: new Date(Date.now() - HOUR).toISOString(),
  closesAt: new Date(Date.now() + 24 * HOUR).toISOString(),
  timeLimitMinutes: null,
  questionsPerStudent: null,
  ...extra,
});
const stu = (id: string) => ({ id, role: "student" as t.Role });
const tch = { id: "tch", role: "teacher" as t.Role };
const opts = ["Price elastic", "Price inelastic", "Unit elastic", "Perfectly inelastic"].map((label, i) => ({ id: "abcd"[i], label }));
const mcq = (n: number) => Array.from({ length: n }, () => ({ type: "mcq", prompt: "Q?", options: opts }));

beforeAll(async () => {
  ({ db, close } = await freshDb());
  for (const [id, role] of [["tch", "teacher"], ["s1", "student"], ["s2", "student"], ["s3", "student"]] as const) {
    await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
    await db.insert(t.profiles).values({ id, role, fullName: id.toUpperCase() });
    if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
    else await db.insert(t.students).values({ profileId: id });
  }
  await db.insert(t.courses).values({ id: "c", slug: "c", title: "IB Economics", subject: "Economics", status: "published" });
  await db.insert(t.courseTeachers).values({ courseId: "c", teacherId: "tch" });
  await db.insert(t.chapters).values({ id: "ch1", courseId: "c", title: "Unit 1: Markets", position: 0 });
  await db.insert(t.batches).values([
    { id: "b1", courseId: "c", name: "IB Economics – Batch 1", teacherId: "tch" },
    { id: "b2", courseId: "c", name: "IB Economics – Batch 2", teacherId: "tch" },
  ]);
  await db.insert(t.enrolments).values([
    { studentId: "s1", courseId: "c", source: "free", batchId: "b1" },
    { studentId: "s2", courseId: "c", source: "free", batchId: "b2" },
    { studentId: "s3", courseId: "c", source: "free", batchId: "b1" },
  ]);
  for (const id of ["m", "m2", "w"]) {
    await db.insert(t.assessments).values({ id, courseId: "c", chapterId: "ch1", kind: "quiz", title: id === "w" ? "Written test" : `Elasticity mission ${id}`, createdBy: "tch" });
  }
  await db.insert(t.assessmentQuestions).values([
    ...Array.from({ length: 6 }, (_, i) => ({ id: `m-q${i}`, assessmentId: "m", position: i, type: "mcq" as const, prompt: `Elasticity question ${i}?`, options: opts, answer: "a", marks: 1 })),
    ...Array.from({ length: 6 }, (_, i) => ({ id: `m2-q${i}`, assessmentId: "m2", position: i, type: "mcq" as const, prompt: `Second mission ${i}?`, options: opts, answer: "b", marks: 2 })),
    { id: "w-q1", assessmentId: "w", position: 0, type: "short_answer" as const, prompt: "Explain PED.", options: [], answer: "Mark scheme", marks: 4 },
  ]);
});

afterAll(() => close?.());

describe("which games fit (rules, no AI)", () => {
  it("offers multiple-choice games for a multiple-choice quiz", () => {
    const ids = missionGameOptions(mcq(10)).map((g) => g.id);
    expect(ids).toContain("speed-round");
    expect(ids).toContain("survival");
    expect(ids).not.toContain("tf-blitz");
    expect(ids).not.toContain("flashcard-match");
  });

  it("offers true or false blitz only when every question is true or false", () => {
    const tf = Array.from({ length: 10 }, () => ({ type: "true_false", prompt: "Statement", options: [] }));
    expect(missionGameOptions(tf).map((g) => g.id)).toContain("tf-blitz");
    expect(missionGameOptions([...tf, ...mcq(3)]).map((g) => g.id)).not.toContain("tf-blitz");
  });

  it("refuses written questions with a reason instead of an empty list", () => {
    const written = [...mcq(5), { type: "short_answer", prompt: "Explain", options: [] }];
    expect(missionGameOptions(written)).toEqual([]);
    expect(missionBlocker(written)).toMatch(/Written/);
    expect(missionBlocker(mcq(6))).toBeNull();
  });

  it("turns flashcards into term-matching questions that the pair games can play", () => {
    const cards = ["Demand", "Supply", "Elasticity", "Subsidy", "Tax"].map((front) => ({ front, back: `Meaning of ${front}` }));
    const qs = flashcardQuestions(cards);
    expect(qs).toHaveLength(5);
    for (const [i, q] of qs.entries()) {
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options).size).toBe(4);
      expect(q.options[q.correct]).toBe(cards[i].front);
    }
    const asQuestions = qs.map((q) => ({ type: "mcq", prompt: q.prompt, options: q.options }));
    expect(missionContentTypes(asQuestions).types).toContain("pair");
    expect(missionGameOptions(asQuestions).map((g) => g.id)).toEqual(expect.arrayContaining(["flashcard-match", "memory-flip", "speed-round"]));
    expect(flashcardQuestions(cards.slice(0, 3))).toEqual([]);
  });
});

describe("posting a mission", () => {
  it("rejects a game that doesn't fit, and a game on written questions", async () => {
    expect(await publishAssessmentTo(db, tch, "c", "m", { ...win(["b1"]), games: ["flashcard-match"] })).toMatchObject({ ok: false });
    expect(await publishAssessmentTo(db, tch, "c", "w", { ...win(["b1"]), games: ["speed-round"] })).toMatchObject({ ok: false, error: expect.stringMatching(/Written/) });
  });

  it("saves the chosen games and attempts with the batches and times", async () => {
    expect(await publishAssessmentTo(db, tch, "c", "m", { ...win(["b1"]), games: ["speed-round", "survival"], attemptsAllowed: 9 })).toEqual({ ok: true });
    const a = await db.select().from(t.assessments).where(eq(t.assessments.id, "m")).get();
    expect(a?.games).toEqual(["speed-round", "survival"]);
    expect(a?.attemptsAllowed).toBe(3); // capped
    expect(await publishAssessmentTo(db, tch, "c", "m", { ...win(["b1"]), games: ["speed-round"] })).toEqual({ ok: true });
    expect((await db.select().from(t.assessments).where(eq(t.assessments.id, "m")).get())?.attemptsAllowed).toBe(1);
  });

  it("shows only on the Missions Board of students in the chosen batches", async () => {
    expect((await studentMissions(db, "s1")).map((m) => m.id)).toEqual(["m"]);
    expect(await studentMissions(db, "s2")).toEqual([]);
    expect(await openMissionCount(db, "s1")).toBe(1);
    await expect(startMission(db, stu("s2"), "m", "speed-round")).rejects.toThrow(/isn't for you/);
    await expect(startMission(db, tch, "m", "speed-round")).rejects.toThrow(/isn't for you/);
  });

  it("can't be taken as an ordinary quiz", async () => {
    expect(await startPaper(db, stu("s1"), "m")).toBeNull();
    await expect(submitAttempt(db, stu("s1"), "m", { "m-q0": "a" }, [])).rejects.toThrow(/Brain Arena/);
  });
});

describe("playing a mission", () => {
  it("never sends the answer key to the browser", async () => {
    await expect(startMission(db, stu("s1"), "m", "survival")).rejects.toThrow(/didn't post/);
    const run = await startMission(db, stu("s1"), "m", "speed-round");
    expect(run.items).toHaveLength(6);
    for (const i of run.items) {
      expect(i.type).toBe("mcq");
      if (i.type === "mcq") expect(i.answer).toBe(-1);
      expect(i.explain).toBeUndefined();
    }
    const json = JSON.stringify(run.items);
    expect(json).not.toContain("m-q"); // question ids stay on the server too
  });

  it("checks on the server, says only right or wrong, and counts the first answer", async () => {
    const run = await startMission(db, stu("s1"), "m", "speed-round");
    const [first, second] = run.items;
    expect(await checkMissionAnswer(db, stu("s1"), run.runId, first.id, "Price elastic")).toEqual({ correct: true, right: "" });
    expect(await checkMissionAnswer(db, stu("s1"), run.runId, second.id, "Unit elastic")).toEqual({ correct: false, right: "" });
    // Changing the answer later doesn't help.
    expect(await checkMissionAnswer(db, stu("s1"), run.runId, second.id, "Price elastic")).toEqual({ correct: false, right: "" });
    // Someone else can't answer on this round.
    await expect(checkMissionAnswer(db, stu("s3"), run.runId, first.id, "Price elastic")).rejects.toThrow();
  });

  it("carries first answers into a new round, so leaving and restarting can't find the answers", async () => {
    const runs = await db.select().from(t.arenaMissionRuns).where(and(eq(t.arenaMissionRuns.assessmentId, "m"), eq(t.arenaMissionRuns.studentId, "s1")));
    const second = runs.sort((a, b) => +a.startedAt - +b.startedAt)[1];
    const wrongQ = Object.entries(second.key).find(([k]) => second.answers[k] === "Unit elastic")![1].q;

    const run = await startMission(db, stu("s1"), "m", "speed-round");
    const fresh = await db.select().from(t.arenaMissionRuns).where(eq(t.arenaMissionRuns.id, run.runId)).get();
    const sameQ = Object.entries(fresh!.key).find(([, v]) => v.q === wrongQ)![0];
    expect(await checkMissionAnswer(db, stu("s1"), run.runId, sameQ, "Price elastic")).toEqual({ correct: false, right: "" });

    // Answer the rest right, then finish: the grade comes from the server's checks.
    for (const i of run.items) if (i.id !== sameQ) await checkMissionAnswer(db, stu("s1"), run.runId, i.id, "Price elastic");
    const res = await finishMission(db, stu("s1"), run.runId, { score: 999_999, durationMs: 40_000 });
    expect(res.marks).toEqual({ score: 5, max: 6 });
    expect(res.xp).toBeGreaterThan(0);
    await expect(finishMission(db, stu("s1"), run.runId, { score: 1, durationMs: 1 })).rejects.toThrow(/already saved/);
  });

  it("writes one graded attempt for Assignments and the Grading queue, and the gamer profile", async () => {
    const attempt = await db
      .select()
      .from(t.assessmentAttempts)
      .where(and(eq(t.assessmentAttempts.assessmentId, "m"), eq(t.assessmentAttempts.studentId, "s1")))
      .get();
    expect(attempt).toMatchObject({ score: 5, maxScore: 6 });
    expect(Object.values(attempt!.answers).filter((a) => a === "a")).toHaveLength(5);
    const session = await db.select().from(t.arenaSessions).where(eq(t.arenaSessions.playerId, "s1")).get();
    expect(session).toMatchObject({ mode: "mission", assessmentId: "m", correct: 5, total: 6 });
    // The browser's claimed points are capped, not trusted.
    expect(session!.score).toBeLessThanOrEqual(6 * 500);
    expect((await db.select().from(t.arenaPlayers).where(eq(t.arenaPlayers.profileId, "s1")).get())?.missionsDone).toBe(1);
  });

  it("allows one attempt unless the teacher allowed more", async () => {
    await expect(startMission(db, stu("s1"), "m", "speed-round")).rejects.toThrow(/already played/);
    expect(await openMissionCount(db, "s1")).toBe(0);
  });

  it("keeps the best of several attempts when the teacher allowed them", async () => {
    expect(await publishAssessmentTo(db, tch, "c", "m2", { ...win(["b1"]), games: ["speed-round"], attemptsAllowed: 2 })).toEqual({ ok: true });
    const play = async (answer: string) => {
      const run = await startMission(db, stu("s3"), "m2", "speed-round");
      for (const i of run.items) await checkMissionAnswer(db, stu("s3"), run.runId, i.id, answer);
      return finishMission(db, stu("s3"), run.runId, { score: 100, durationMs: 10_000 });
    };
    expect((await play("Unit elastic")).marks).toEqual({ score: 0, max: 12 });
    expect((await play("Price inelastic")).marks).toEqual({ score: 12, max: 12 });
    const attempt = await db.select().from(t.assessmentAttempts).where(and(eq(t.assessmentAttempts.assessmentId, "m2"), eq(t.assessmentAttempts.studentId, "s3"))).get();
    expect(attempt?.score).toBe(12);
    await expect(startMission(db, stu("s3"), "m2", "speed-round")).rejects.toThrow(/all 2 attempts/);
  });

  it("refuses once the mission has closed", async () => {
    await db.update(t.assessments).set({ closesAt: new Date(Date.now() - HOUR) }).where(eq(t.assessments.id, "m2"));
    await expect(startMission(db, stu("s1"), "m2", "speed-round")).rejects.toThrow(/closed/);
  });

  it("free play never reaches assessment grades", async () => {
    const before = (await db.select().from(t.assessmentAttempts)).length;
    await saveSession(db, stu("s2"), { gameId: "speed-round", subject: "economics", level: "ib", mode: "solo", correct: 5, total: 8, score: 900, durationMs: 60_000 });
    expect((await db.select().from(t.assessmentAttempts)).length).toBe(before);
    expect((await db.select().from(t.arenaSessions).where(eq(t.arenaSessions.playerId, "s2")).get())?.assessmentId).toBeNull();
  });
});
