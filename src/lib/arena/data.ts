import "server-only";
import { and, desc, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { t } from "@/db";
import { cleanExamText, hasFurniture } from "@/lib/quiz-check";
import { canPlayArena, type Actor } from "@/lib/permissions";
import { isLevel, isSubject, itemProblem, seeded, shuffle, type ContentType, type Item, type Level, type Subject } from "./content";
import { gameById, suits } from "./games";
import { BADGES, clampResult, dayKey, gamerTag, isMastered, levelFromXp, liveStreak, newBadges, nextStreak, rewards, type SessionResult } from "./progress";
import { SEED_VERSION, seedItems } from "./seed";
import { arenaLevel, arenaSubject, matchTopic, topicById, topicsFor } from "./topics";

// ───────────── Content ─────────────

const EXTERNAL_EVERY_MS = 6 * 3600_000;

async function meta(db: Db, key: string) {
  return (await db.select({ value: t.arenaMeta.value }).from(t.arenaMeta).where(eq(t.arenaMeta.key, key)).get())?.value ?? null;
}
async function setMeta(db: Db, key: string, value: string) {
  await db.insert(t.arenaMeta).values({ key, value }).onConflictDoUpdate({ target: t.arenaMeta.key, set: { value } });
}

function toRow(i: Item, source: string) {
  const { id, subject, levels, topic, difficulty, explain, ...body } = i;
  return { id, subject, levels, topic, difficulty, type: i.type, body: body as Record<string, unknown>, explain: explain ?? null, source };
}

async function insertRows(db: Db, rows: ReturnType<typeof toRow>[]) {
  for (let n = 0; n < rows.length; n += 40) {
    const chunk = rows.slice(n, n + 40);
    await db.batch(
      chunk.map((r) =>
        db
          .insert(t.arenaItems)
          .values(r)
          .onConflictDoUpdate({ target: t.arenaItems.id, set: { subject: r.subject, levels: r.levels, topic: r.topic, difficulty: r.difficulty, type: r.type, body: r.body, explain: r.explain, source: r.source } }),
      ) as never,
    );
  }
}

/**
 * Makes sure D1 holds the current seeded content (re-seeded when SEED_VERSION changes) and, every
 * few hours, the question bank's checked multiple-choice questions and published flashcards.
 * Cheap when nothing is due: two small reads.
 */
export async function ensureArenaContent(db: Db, now = new Date()) {
  if ((await meta(db, "seed_version")) !== String(SEED_VERSION)) {
    const items = seedItems();
    await insertRows(db, items.map((i) => toRow(i, "seed")));
    const keep = new Set(items.map((i) => i.id));
    const stale = (await db.select({ id: t.arenaItems.id }).from(t.arenaItems).where(eq(t.arenaItems.source, "seed"))).filter((r) => !keep.has(r.id));
    for (let n = 0; n < stale.length; n += 80) await db.delete(t.arenaItems).where(inArray(t.arenaItems.id, stale.slice(n, n + 80).map((r) => r.id)));
    await setMeta(db, "seed_version", String(SEED_VERSION));
  }
  const synced = Number(await meta(db, "external_synced_at")) || 0;
  if (now.getTime() - synced > EXTERNAL_EVERY_MS) {
    await syncExternalContent(db);
    await setMeta(db, "external_synced_at", String(now.getTime()));
  }
}

/** The question bank's usable multiple-choice questions and published flashcards, as arena items. */
export async function externalItems(db: Db): Promise<Item[]> {
  const Q = t.paperQuestions;
  const bank = await db
    .select({ id: Q.id, programmeId: Q.programmeId, subjectId: Q.subjectId, topic: Q.topic, prompt: Q.prompt, options: Q.options, correct: Q.correct, explanation: Q.explanation })
    .from(Q)
    .where(and(eq(Q.type, "mcq"), isNotNull(Q.correct), inArray(Q.answerStatus, ["official", "printed"])));
  const out: Item[] = [];
  for (const q of bank) {
    const subject = arenaSubject(q.subjectId);
    const level = arenaLevel(q.programmeId);
    const prompt = cleanExamText(q.prompt);
    const options = (q.options ?? []).map((o) => cleanExamText(o));
    if (!subject || !level || !prompt || hasFurniture(prompt) || options.length < 2 || options.length > 5) continue;
    const item: Item = { id: `b-${q.id}`, type: "mcq", q: prompt, options, answer: q.correct!, subject, levels: [level], topic: matchTopic(subject, q.topic ?? prompt), difficulty: 2, explain: q.explanation ?? undefined };
    if (!itemProblem(item)) out.push(item);
  }

  const D = t.aiDrafts;
  const cards = await db
    .select({ id: D.id, content: D.content, courseSubject: t.courses.subject, programmeId: t.offerings.programmeId, title: D.title })
    .from(D)
    .innerJoin(t.courses, eq(t.courses.id, D.courseId))
    .leftJoin(t.offerings, eq(t.offerings.id, t.courses.offeringId))
    .where(and(eq(D.tool, "flashcards"), inArray(D.status, ["approved", "published"])));
  for (const d of cards) {
    const subject = arenaSubject(d.courseSubject);
    const level = arenaLevel(d.programmeId);
    const list = (d.content as { cards?: { front: string; back: string }[] })?.cards ?? [];
    if (!subject || !level) continue;
    list.forEach((c, n) => {
      const term = (c.front ?? "").trim();
      const definition = (c.back ?? "").trim();
      if (!term || !definition || term.length > 60) return;
      out.push({ id: `f-${d.id}-${n}`, type: "pair", term, definition, subject, levels: [level], topic: matchTopic(subject, `${d.title} ${term}`), difficulty: 2 });
    });
  }
  return out;
}

export async function syncExternalContent(db: Db) {
  await db.delete(t.arenaItems).where(inArray(t.arenaItems.source, ["bank", "flashcards"]));
  const items = await externalItems(db);
  await insertRows(db, items.map((i) => toRow(i, i.id.startsWith("b-") ? "bank" : "flashcards")));
}

function fromRow(r: typeof t.arenaItems.$inferSelect): Item {
  return { ...(r.body as object), id: r.id, subject: r.subject, levels: r.levels, topic: r.topic, difficulty: r.difficulty, explain: r.explain ?? undefined } as Item;
}

export type ItemQuery = { subject: Subject; level: Level; topic?: string | null; types: readonly ContentType[]; limit?: number; only?: Parameters<typeof suits>[0]["only"]; seed?: string; difficulty?: 1 | 2 | 3 | null };

/** Items for a round: this subject, level and (optional) topic, of the types the game plays, shuffled. */
export async function loadItems(db: Db, q: ItemQuery): Promise<Item[]> {
  const I = t.arenaItems;
  const rows = await db
    .select()
    .from(I)
    .where(and(eq(I.subject, q.subject), inArray(I.type, [...q.types]), q.topic ? eq(I.topic, q.topic) : undefined));
  const items = rows.map(fromRow).filter((i) => i.levels.includes(q.level) && suits({ only: q.only }, i as never));
  const rnd = q.seed ? seeded(q.seed) : Math.random;
  const mixed = shuffle(items, rnd);
  if (!q.difficulty) return mixed.slice(0, q.limit ?? 80);
  // Chosen difficulty first; nearer levels fill in when a topic is short of them.
  const d = q.difficulty;
  return mixed.sort((a, b) => Math.abs(a.difficulty - d) - Math.abs(b.difficulty - d)).slice(0, q.limit ?? 80);
}

/** How many items each topic has for a subject and level (topic filter chips show only playable topics). */
export async function topicCounts(db: Db, subject: Subject, level: Level) {
  const rows = await db.select({ topic: t.arenaItems.topic, levels: t.arenaItems.levels }).from(t.arenaItems).where(eq(t.arenaItems.subject, subject));
  const counts = new Map<string, number>();
  for (const r of rows) if (r.levels.includes(level)) counts.set(r.topic, (counts.get(r.topic) ?? 0) + 1);
  return topicsFor(subject, level).map((tp) => ({ id: tp.id, title: tp.title, count: counts.get(tp.id) ?? 0 }));
}

// ───────────── Player ─────────────

export async function ensurePlayer(db: Db, profileId: string) {
  const P = t.arenaPlayers;
  let p = await db.select().from(P).where(eq(P.profileId, profileId)).get();
  if (!p) {
    await db.insert(P).values({ profileId, gamerTag: gamerTag(profileId) }).onConflictDoNothing();
    p = await db.select().from(P).where(eq(P.profileId, profileId)).get();
  }
  return p!;
}

/** The subject and level a student most likely wants: from their first enrolled course. */
export async function playerDefaults(db: Db, profileId: string): Promise<{ subject: Subject; level: Level }> {
  const row = await db
    .select({ subject: t.courses.subject, programmeId: t.offerings.programmeId })
    .from(t.enrolments)
    .innerJoin(t.courses, eq(t.courses.id, t.enrolments.courseId))
    .leftJoin(t.offerings, eq(t.offerings.id, t.courses.offeringId))
    .where(eq(t.enrolments.studentId, profileId))
    .get();
  return { subject: arenaSubject(row?.subject) ?? "economics", level: arenaLevel(row?.programmeId) ?? "igcse" };
}

export type SaveInput = {
  gameId: string;
  subject: string;
  level: string;
  topic?: string | null;
  mode: "solo" | "multi" | "daily" | "boss";
  correct: number;
  total: number;
  score: number;
  durationMs: number;
  won?: boolean;
  /** Answers right / answered per topic in this round. */
  topics?: Record<string, [number, number]>;
  /** Minutes east of UTC on the player's device (for their calendar day). */
  tzOffset?: number;
};

export class ArenaError extends Error {}

/** Saves a free-play session to the gamer profile (never to assessment grades) and returns what it earned. */
export async function saveSession(db: Db, actor: Actor, input: SaveInput, now = new Date()) {
  if (!canPlayArena(actor)) throw new ArenaError("Brain Arena is for students.");
  const game = gameById.get(input.gameId);
  if (!game) throw new ArenaError("Unknown game.");
  if (!isSubject(input.subject) || !isLevel(input.level)) throw new ArenaError("Choose a subject and level.");
  if (!["solo", "multi", "daily", "boss"].includes(input.mode)) throw new ArenaError("Unknown mode.");
  const tz = Math.max(-720, Math.min(840, Math.round(Number(input.tzOffset) || 0)));
  const day = dayKey(now, tz);
  let mode = input.mode;
  // Only the first daily challenge of the day counts as one.
  if (mode === "daily") {
    const done = await db
      .select({ id: t.arenaSessions.id })
      .from(t.arenaSessions)
      .where(and(eq(t.arenaSessions.playerId, actor!.id), eq(t.arenaSessions.mode, "daily"), eq(t.arenaSessions.day, day)))
      .get();
    if (done) mode = "solo";
  }
  if (mode === "boss" && game.id !== "boss-battle") mode = "solo";
  return applyToProfile(db, actor!.id, {
    gameId: game.id,
    subject: input.subject,
    level: input.level,
    topic: input.topic && topicById.has(input.topic) ? input.topic : null,
    mode,
    assessmentId: null,
    result: { correct: input.correct, total: input.total, score: input.score, durationMs: input.durationMs, mode, won: Boolean(input.won) },
    topics: input.topics ?? {},
    day,
  });
}

type Apply = {
  gameId: string;
  subject: string;
  level: string | null;
  topic: string | null;
  mode: "solo" | "multi" | "mission" | "daily" | "boss";
  assessmentId: string | null;
  result: SessionResult;
  topics: Record<string, [number, number]>;
  day: string;
};

/** Adds one session to the profile: totals, streak, per-game best, topic accuracy, badges. Shared by free play and missions. */
export async function applyToProfile(db: Db, playerId: string, a: Apply) {
  const player = await ensurePlayer(db, playerId);
  const G = t.arenaGameStats;
  const stat = await db.select().from(G).where(and(eq(G.playerId, playerId), eq(G.gameId, a.gameId))).get();
  const r = clampResult(a.result);
  const newBest = r.total > 0 && r.score > (stat?.bestScore ?? 0) && (stat?.plays ?? 0) > 0;
  const earned = rewards({ ...r, newBest });
  const streak = nextStreak(player.streak, player.lastPlayedDay, a.day);
  const levelBefore = levelFromXp(player.xp).level;
  const P = t.arenaPlayers;

  // Topic counts can't exceed the round's own numbers.
  const topics: [string, number, number][] = [];
  let budget = r.total;
  for (const [topic, [c, n]] of Object.entries(a.topics)) {
    const tp = topicById.get(topic);
    const total = Math.min(Math.max(0, Math.floor(n || 0)), budget);
    if (!tp || total <= 0) continue;
    budget -= total;
    topics.push([topic, Math.min(total, Math.max(0, Math.floor(c || 0))), total]);
  }
  if (!topics.length && a.topic && r.total) topics.push([a.topic, r.correct, r.total]);

  const perfect = r.total >= 5 && r.correct === r.total;
  await db.batch([
    db.insert(t.arenaSessions).values({
      playerId,
      gameId: a.gameId,
      subject: a.subject,
      level: a.level,
      topic: a.topic,
      mode: a.mode,
      assessmentId: a.assessmentId,
      score: r.score,
      correct: r.correct,
      total: r.total,
      durationMs: r.durationMs,
      xp: earned.xp,
      coins: earned.coins,
      won: r.won ?? null,
      day: a.day,
    }),
    db
      .update(P)
      .set({
        xp: sql`${P.xp} + ${earned.xp}`,
        coins: sql`${P.coins} + ${earned.coins}`,
        totalScore: sql`${P.totalScore} + ${r.score}`,
        gamesPlayed: sql`${P.gamesPlayed} + 1`,
        timePlayedMs: sql`${P.timePlayedMs} + ${r.durationMs}`,
        streak,
        bestStreak: sql`max(${P.bestStreak}, ${streak})`,
        lastPlayedDay: a.day,
        multiWins: a.mode === "multi" && r.won ? sql`${P.multiWins} + 1` : undefined,
        missionsDone: a.mode === "mission" ? sql`${P.missionsDone} + 1` : undefined,
        dailiesDone: a.mode === "daily" ? sql`${P.dailiesDone} + 1` : undefined,
        bossWins: a.mode === "boss" && r.won ? sql`${P.bossWins} + 1` : undefined,
        perfectRounds: perfect ? sql`${P.perfectRounds} + 1` : undefined,
      })
      .where(eq(P.profileId, playerId)),
    db
      .insert(G)
      .values({ playerId, gameId: a.gameId, plays: 1, bestScore: r.score, totalScore: r.score, lastPlayedAt: new Date() })
      .onConflictDoUpdate({
        target: [G.playerId, G.gameId],
        set: { plays: sql`${G.plays} + 1`, bestScore: sql`max(${G.bestScore}, ${r.score})`, totalScore: sql`${G.totalScore} + ${r.score}`, lastPlayedAt: new Date() },
      }),
    ...topics.map(([topic, c, n]) =>
      db
        .insert(t.arenaTopicStats)
        .values({ playerId, topic, subject: topicById.get(topic)!.subject, correct: c, total: n })
        .onConflictDoUpdate({
          target: [t.arenaTopicStats.playerId, t.arenaTopicStats.topic],
          set: { correct: sql`${t.arenaTopicStats.correct} + ${c}`, total: sql`${t.arenaTopicStats.total} + ${n}` },
        }),
    ),
  ] as never);

  const after = (await db.select().from(P).where(eq(P.profileId, playerId)).get())!;
  const badges = await awardBadges(db, after);
  const lv = levelFromXp(after.xp);
  return {
    xp: earned.xp,
    coins: earned.coins,
    accuracy: earned.accuracy,
    newBest,
    badges,
    levelUp: lv.level > levelBefore,
    totals: { xp: after.xp, coins: after.coins, totalScore: after.totalScore, streak: after.streak, level: lv.level, into: lv.into, need: lv.need, gamesPlayed: after.gamesPlayed },
  };
}

async function awardBadges(db: Db, p: typeof t.arenaPlayers.$inferSelect) {
  const [have, games, topics] = await Promise.all([
    db.select({ id: t.arenaBadges.badgeId }).from(t.arenaBadges).where(eq(t.arenaBadges.playerId, p.profileId)),
    db.select({ n: sql<number>`count(*)` }).from(t.arenaGameStats).where(eq(t.arenaGameStats.playerId, p.profileId)).get(),
    db.select().from(t.arenaTopicStats).where(eq(t.arenaTopicStats.playerId, p.profileId)),
  ]);
  const fresh = newBadges(
    {
      gamesPlayed: p.gamesPlayed,
      level: levelFromXp(p.xp).level,
      streak: p.streak,
      distinctGames: Number(games?.n ?? 0),
      multiWins: p.multiWins,
      missionsDone: p.missionsDone,
      dailiesDone: p.dailiesDone,
      bossWins: p.bossWins,
      perfectRounds: p.perfectRounds,
      masteredTopics: topics.filter((x) => isMastered(x.correct, x.total)).map((x) => x.topic),
    },
    new Set(have.map((h) => h.id)),
  );
  if (fresh.length) await db.insert(t.arenaBadges).values(fresh.map((badgeId) => ({ playerId: p.profileId, badgeId }))).onConflictDoNothing();
  return fresh;
}

// ───────────── Profile, analytics, leaderboard ─────────────

/** The HUD's numbers. */
export async function hud(db: Db, profileId: string, now = new Date()) {
  const p = await ensurePlayer(db, profileId);
  const lv = levelFromXp(p.xp);
  return {
    gamerTag: p.gamerTag,
    avatar: p.avatar,
    xp: p.xp,
    level: lv.level,
    into: lv.into,
    need: lv.need,
    coins: p.coins,
    totalScore: p.totalScore,
    streak: liveStreak(p.streak, p.lastPlayedDay, dayKey(now)),
  };
}
export type Hud = Awaited<ReturnType<typeof hud>>;

export async function analytics(db: Db, profileId: string, now = new Date()) {
  const p = await ensurePlayer(db, profileId);
  const since = new Date(now.getTime() - 90 * 86_400_000);
  const S = t.arenaSessions;
  const [sessions, games, topics, badges] = await Promise.all([
    db.select().from(S).where(and(eq(S.playerId, profileId), gte(S.createdAt, since))).orderBy(S.createdAt),
    db.select().from(t.arenaGameStats).where(eq(t.arenaGameStats.playerId, profileId)).orderBy(desc(t.arenaGameStats.plays)),
    db.select().from(t.arenaTopicStats).where(eq(t.arenaTopicStats.playerId, profileId)),
    db.select().from(t.arenaBadges).where(eq(t.arenaBadges.playerId, profileId)),
  ]);

  // XP over time: lifetime XP at the end of each day, working back from today's total.
  const byDay = new Map<string, { xp: number; ms: number; games: number }>();
  for (const s of sessions) {
    const d = byDay.get(s.day) ?? { xp: 0, ms: 0, games: 0 };
    d.xp += s.xp;
    d.ms += s.durationMs;
    d.games += 1;
    byDay.set(s.day, d);
  }
  const days = [...byDay.keys()].sort();
  let running = p.xp - sessions.reduce((n, s) => n + s.xp, 0);
  const xpSeries = days.map((d) => {
    running += byDay.get(d)!.xp;
    return { day: d, xp: running, level: levelFromXp(running).level, games: byDay.get(d)!.games, minutes: Math.round(byDay.get(d)!.ms / 60_000) };
  });

  const topicRows = topics
    .filter((x) => x.total > 0)
    .map((x) => ({ topic: x.topic, title: topicById.get(x.topic)?.title ?? x.topic, subject: x.subject, correct: x.correct, total: x.total, accuracy: x.correct / x.total, mastered: isMastered(x.correct, x.total) }));
  const ranked = topicRows.filter((x) => x.total >= 5).sort((a, b) => b.accuracy - a.accuracy);
  const bySubject = (["economics", "business", "accounting"] as const).map((s) => {
    const rows = topicRows.filter((x) => x.subject === s);
    const c = rows.reduce((n, x) => n + x.correct, 0);
    const n = rows.reduce((m, x) => m + x.total, 0);
    return { subject: s, correct: c, total: n, accuracy: n ? c / n : 0 };
  });
  const weakest = ranked.slice(-3).reverse();
  const lv = levelFromXp(p.xp);
  return {
    player: { gamerTag: p.gamerTag, avatar: p.avatar, xp: p.xp, coins: p.coins, totalScore: p.totalScore, gamesPlayed: p.gamesPlayed, timePlayedMs: p.timePlayedMs, streak: liveStreak(p.streak, p.lastPlayedDay, dayKey(now)), bestStreak: p.bestStreak, level: lv.level, into: lv.into, need: lv.need, owned: p.owned, blockInvites: p.blockInvites },
    xpSeries,
    activeDays: days,
    recent: [...sessions].reverse().slice(0, 12).map((s) => ({ id: s.id, gameId: s.gameId, subject: s.subject, topic: s.topic, mode: s.mode, score: s.score, correct: s.correct, total: s.total, xp: s.xp, coins: s.coins, at: s.createdAt })),
    games: games.map((g) => ({ gameId: g.gameId, plays: g.plays, best: g.bestScore, total: g.totalScore })),
    bySubject,
    topics: topicRows.sort((a, b) => a.title.localeCompare(b.title)),
    strongest: ranked.slice(0, 3),
    weakest,
    badges: badges.map((b) => ({ id: b.badgeId, at: b.earnedAt })),
    allBadges: BADGES.map(({ id, name, how, icon }) => ({ id, name, how, icon })),
  };
}
export type Analytics = Awaited<ReturnType<typeof analytics>>;

/** Monday 00:00 UTC of this week. */
export function weekStart(now: Date) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dow = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - dow * 86_400_000);
}

/** This week's leaderboard by total score (gamer tags only, never names). */
export async function leaderboard(db: Db, me: string, opts: { subject?: Subject | null; gameId?: string | null } = {}, now = new Date()) {
  const S = t.arenaSessions;
  const rows = await db
    .select({ playerId: S.playerId, score: sql<number>`sum(${S.score})`, games: sql<number>`count(*)`, tag: t.arenaPlayers.gamerTag, avatar: t.arenaPlayers.avatar })
    .from(S)
    .innerJoin(t.arenaPlayers, eq(t.arenaPlayers.profileId, S.playerId))
    .where(and(gte(S.createdAt, weekStart(now)), opts.subject ? eq(S.subject, opts.subject) : undefined, opts.gameId ? eq(S.gameId, opts.gameId) : undefined))
    .groupBy(S.playerId)
    .orderBy(desc(sql`sum(${S.score})`));
  const ranked = rows.map((r, n) => ({ rank: n + 1, tag: r.tag, avatar: r.avatar, score: Number(r.score), games: Number(r.games), me: r.playerId === me }));
  return { top: ranked.slice(0, 20), mine: ranked.find((r) => r.me) ?? null, players: ranked.length };
}

/** Today's daily challenge: the same 10 mixed questions for everyone on this subject and level. */
export async function dailyChallenge(db: Db, profileId: string, subject: Subject, level: Level, now = new Date(), tzOffset = 0) {
  const day = dayKey(now, tzOffset);
  const items = await loadItems(db, { subject, level, types: ["mcq", "tf", "gap", "numeric"], limit: 10, seed: `daily-${day}-${subject}-${level}` });
  const done = await db
    .select({ id: t.arenaSessions.id, score: t.arenaSessions.score })
    .from(t.arenaSessions)
    .where(and(eq(t.arenaSessions.playerId, profileId), eq(t.arenaSessions.mode, "daily"), eq(t.arenaSessions.day, day)))
    .get();
  return { day, items, done: done ?? null };
}

export async function updateAvatar(db: Db, actor: Actor, avatar: { body: string; face: string; hat: string; trail: string }) {
  if (!canPlayArena(actor)) throw new ArenaError("Brain Arena is for students.");
  const { AVATAR_ITEMS, canUseItem } = await import("./progress");
  const p = await ensurePlayer(db, actor!.id);
  const lv = levelFromXp(p.xp).level;
  const owned = new Set(p.owned);
  for (const slot of ["body", "face", "hat", "trail"] as const) {
    const item = AVATAR_ITEMS.find((i) => i.slot === slot && i.id === avatar[slot]);
    if (!item || !canUseItem(item, lv, owned)) throw new ArenaError(`That ${slot} isn't unlocked yet.`);
  }
  await db.update(t.arenaPlayers).set({ avatar }).where(eq(t.arenaPlayers.profileId, actor!.id));
}

export async function buyAvatarItem(db: Db, actor: Actor, slot: string, id: string) {
  if (!canPlayArena(actor)) throw new ArenaError("Brain Arena is for students.");
  const { AVATAR_ITEMS } = await import("./progress");
  const item = AVATAR_ITEMS.find((i) => i.slot === slot && i.id === id);
  if (!item?.coins) throw new ArenaError("That item isn't for sale.");
  const key = `${slot}:${id}`;
  const p = await ensurePlayer(db, actor!.id);
  if (p.owned.includes(key)) return;
  // The coin check and the spend happen in one statement, so a double click can't overspend.
  const res = await db
    .update(t.arenaPlayers)
    .set({ coins: sql`${t.arenaPlayers.coins} - ${item.coins}`, owned: [...p.owned, key] })
    .where(and(eq(t.arenaPlayers.profileId, actor!.id), gte(t.arenaPlayers.coins, item.coins)))
    .returning({ coins: t.arenaPlayers.coins });
  if (!res.length) throw new ArenaError(`You need ${item.coins} coins.`);
}

export async function setBlockInvites(db: Db, actor: Actor, block: boolean) {
  if (!canPlayArena(actor)) throw new ArenaError("Brain Arena is for students.");
  await ensurePlayer(db, actor!.id);
  await db.update(t.arenaPlayers).set({ blockInvites: block }).where(eq(t.arenaPlayers.profileId, actor!.id));
}

