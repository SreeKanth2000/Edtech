import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/*
 * Brain Arena's gamer profile: content is seeded into D1, rounds load by subject/level/topic/type,
 * and every free-play session adds up (XP, level, coins, score, streak, per-game bests, topic accuracy,
 * badges), never touching assessment grades. Leaderboards show gamer tags only.
 */

let db: Db;
let close: () => void;
vi.mock("@/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db")>()), getDb: () => db }));
vi.mock("server-only", () => ({}));

const { ensureArenaContent, loadItems, saveSession, analytics, leaderboard, hud, dailyChallenge, buyAvatarItem, updateAvatar, ArenaError, topicCounts } = await import("@/lib/arena/data");
const { canPlayArena } = await import("@/lib/permissions");
const { levelFromXp, nextStreak, liveStreak, rewards, clampResult } = await import("@/lib/arena/progress");
const { seedItems } = await import("@/lib/arena/seed");
const { eq } = await import("drizzle-orm");

const s1 = { id: "s1", role: "student" as t.Role };
const s2 = { id: "s2", role: "student" as t.Role };
const tch = { id: "tch", role: "teacher" as t.Role };
const DAY = 86_400_000;
const at = (iso: string) => new Date(`${iso}T10:00:00Z`);

beforeAll(async () => {
  ({ db, close } = await freshDb());
  for (const [id, role] of [["s1", "student"], ["s2", "student"], ["tch", "teacher"]] as const) {
    await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
    await db.insert(t.profiles).values({ id, role, fullName: `Real Name ${id}` });
    if (role === "student") await db.insert(t.students).values({ profileId: id });
  }
  await ensureArenaContent(db, at("2026-12-01"));
});
afterAll(() => close());

const round = (over: Partial<Parameters<typeof saveSession>[2]> = {}) => ({
  gameId: "speed-round",
  subject: "economics",
  level: "igcse",
  topic: "econ-elasticity",
  mode: "solo" as const,
  correct: 8,
  total: 10,
  score: 900,
  durationMs: 60_000,
  ...over,
});

describe("content in D1", () => {
  it("seeds every item once and re-runs cheaply", async () => {
    const n = (await db.select().from(t.arenaItems)).length;
    expect(n).toBe(seedItems().length);
    await ensureArenaContent(db, at("2026-12-01"));
    expect((await db.select().from(t.arenaItems)).length).toBe(n);
  });
  it("loads a round by subject, level, topic and type", async () => {
    const items = await loadItems(db, { subject: "economics", level: "igcse", topic: "econ-elasticity", types: ["mcq", "tf"] });
    expect(items.length).toBeGreaterThan(10);
    expect(items.every((i) => i.topic === "econ-elasticity" && ["mcq", "tf"].includes(i.type) && i.levels.includes("igcse"))).toBe(true);
  });
  it("keeps IB-free accounting off the IB shelf", async () => {
    expect(await loadItems(db, { subject: "accounting", level: "ib", types: ["mcq"] })).toHaveLength(0);
    expect((await topicCounts(db, "accounting", "igcse")).every((x) => x.count > 0)).toBe(true);
  });
  it("gives everyone the same daily challenge", async () => {
    const a = await dailyChallenge(db, "s1", "business", "ib", at("2026-12-02"));
    const b = await dailyChallenge(db, "s2", "business", "ib", at("2026-12-02"));
    expect(a.items.map((i) => i.id)).toEqual(b.items.map((i) => i.id));
    expect(a.items).toHaveLength(10);
  });
});

describe("rules", () => {
  it("levels need 100, 150, 200… XP", () => {
    expect(levelFromXp(0).level).toBe(1);
    expect(levelFromXp(99).level).toBe(1);
    expect(levelFromXp(100).level).toBe(2);
    expect(levelFromXp(250)).toMatchObject({ level: 3, into: 0, need: 200 });
  });
  it("streaks: same day keeps, next day adds, a gap restarts", () => {
    expect(nextStreak(3, "2026-12-01", "2026-12-01")).toBe(3);
    expect(nextStreak(3, "2026-12-01", "2026-12-02")).toBe(4);
    expect(nextStreak(3, "2026-11-28", "2026-12-02")).toBe(1);
    expect(liveStreak(5, "2026-11-28", "2026-12-02")).toBe(0);
  });
  it("caps tampered numbers", () => {
    expect(clampResult({ correct: 50, total: 10, score: 1e9, durationMs: -5, mode: "solo" })).toMatchObject({ correct: 10, total: 10, score: 5000, durationMs: 0 });
    expect(rewards({ correct: 0, total: 0, score: 0, durationMs: 0, mode: "daily" }).xp).toBe(0);
  });
});

describe("saving sessions to the gamer profile", () => {
  it("is for students only", async () => {
    expect(canPlayArena(s1)).toBe(true);
    expect(canPlayArena(tch)).toBe(false);
    expect(canPlayArena(null)).toBe(false);
    await expect(saveSession(db, tch, round())).rejects.toBeInstanceOf(ArenaError);
    await expect(saveSession(db, s1, round({ gameId: "nope" }))).rejects.toBeInstanceOf(ArenaError);
  });

  it("adds up XP, coins, score, games and streak after every game", async () => {
    const r1 = await saveSession(db, s1, round(), at("2026-12-01"));
    expect(r1.xp).toBeGreaterThan(0);
    expect(r1.badges).toContain("first-game");
    const r2 = await saveSession(db, s1, round({ score: 1200 }), at("2026-12-02"));
    expect(r2.newBest).toBe(true);
    expect(r2.totals.xp).toBe(r1.xp + r2.xp);
    expect(r2.totals.totalScore).toBe(2100);
    expect(r2.totals.gamesPlayed).toBe(2);
    expect(r2.totals.streak).toBe(2);
    const h = await hud(db, "s1", at("2026-12-02"));
    expect(h).toMatchObject({ xp: r2.totals.xp, coins: r1.coins + r2.coins, streak: 2 });
    // A gap shows as a broken streak in the HUD.
    expect((await hud(db, "s1", new Date(at("2026-12-02").getTime() + 3 * DAY))).streak).toBe(0);
  });

  it("records topic accuracy and per-game bests, and never writes assessment grades", async () => {
    await saveSession(db, s1, round({ gameId: "survival", topics: { "econ-elasticity": [4, 5], "econ-trade": [1, 5], bogus: [9, 9] } }), at("2026-12-02"));
    const a = await analytics(db, "s1", at("2026-12-02"));
    const el = a.topics.find((x) => x.topic === "econ-elasticity")!;
    expect(el.total).toBe(25); // 10 + 10 from the first two rounds' topic, + 5
    expect(a.topics.some((x) => x.topic === "bogus")).toBe(false);
    expect(a.games.find((g) => g.gameId === "speed-round")).toMatchObject({ plays: 2, best: 1200 });
    expect(a.xpSeries.at(-1)!.xp).toBe(a.player.xp);
    expect((await db.select().from(t.assessmentAttempts)).length).toBe(0);
    expect((await db.select().from(t.attemptGrades)).length).toBe(0);
  });

  it("counts only the first daily challenge of a day", async () => {
    const d1 = await saveSession(db, s2, round({ mode: "daily" }), at("2026-12-03"));
    const d2 = await saveSession(db, s2, round({ mode: "daily" }), at("2026-12-03"));
    expect(d1.xp).toBeGreaterThan(d2.xp);
    const p = await db.select().from(t.arenaPlayers).where(eq(t.arenaPlayers.profileId, "s2")).get();
    expect(p!.dailiesDone).toBe(1);
  });

  it("ranks the week by score with gamer tags, never real names", async () => {
    const lb = await leaderboard(db, "s2", {}, at("2026-12-03"));
    expect(lb.top.length).toBeGreaterThan(0);
    expect(JSON.stringify(lb)).not.toContain("Real Name");
    expect(lb.mine?.me).toBe(true);
  });

  it("unlocks avatar items by level and coins only", async () => {
    await expect(updateAvatar(db, s2, { body: "holo", face: "smile", hat: "none", trail: "none" })).rejects.toBeInstanceOf(ArenaError);
    await db.update(t.arenaPlayers).set({ coins: 120 }).where(eq(t.arenaPlayers.profileId, "s2"));
    await expect(buyAvatarItem(db, s2, "face", "cool")).rejects.toThrow(/150 coins/);
    await db.update(t.arenaPlayers).set({ coins: 160 }).where(eq(t.arenaPlayers.profileId, "s2"));
    await buyAvatarItem(db, s2, "face", "cool");
    await updateAvatar(db, s2, { body: "coral", face: "cool", hat: "none", trail: "none" });
    const p = await db.select().from(t.arenaPlayers).where(eq(t.arenaPlayers.profileId, "s2")).get();
    expect(p).toMatchObject({ coins: 10, avatar: { face: "cool" } });
  });
});
