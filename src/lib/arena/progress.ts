/**
 * Brain Arena progression: XP, levels, coins, streaks and badges. Pure, so the server, the HUD and
 * the tests agree on every number.
 */

/** XP needed to go from level L to L+1: 100, 150, 200… */
export const xpForNext = (level: number) => 100 + 50 * (level - 1);

/** Level and progress from lifetime XP. */
export function levelFromXp(xp: number) {
  let level = 1;
  let left = Math.max(0, Math.floor(xp));
  while (left >= xpForNext(level)) {
    left -= xpForNext(level);
    level += 1;
  }
  return { level, into: left, need: xpForNext(level), pct: left / xpForNext(level) };
}

export type SessionResult = {
  correct: number;
  total: number;
  /** Game points (with combos, speed bonuses). */
  score: number;
  durationMs: number;
  mode: "solo" | "multi" | "mission" | "daily" | "boss";
  won?: boolean;
  newBest?: boolean;
};

/** Caps that keep a tampered client from claiming impossible numbers. */
export const MAX_SCORE_PER_ITEM = 500;
export const MAX_ITEMS_PER_SESSION = 120;

/** Cleans a reported result: whole numbers, correct ≤ total, score within what the items allow. */
export function clampResult(r: SessionResult): SessionResult {
  const total = Math.min(MAX_ITEMS_PER_SESSION, Math.max(0, Math.floor(r.total || 0)));
  const correct = Math.min(total, Math.max(0, Math.floor(r.correct || 0)));
  const cap = Math.max(total, 1) * MAX_SCORE_PER_ITEM;
  const score = Math.min(cap, Math.max(0, Math.floor(r.score || 0)));
  const durationMs = Math.min(60 * 60_000, Math.max(0, Math.floor(r.durationMs || 0)));
  return { ...r, total, correct, score, durationMs };
}

/** XP and coins a session earns. Accuracy matters more than volume; wins, bests and dailies add bonuses. */
export function rewards(r: SessionResult) {
  const c = clampResult(r);
  const accuracy = c.total ? c.correct / c.total : 0;
  let xp = c.correct * 10 + Math.round(accuracy * 20) + Math.min(40, Math.floor(c.score / 50));
  if (c.won) xp += 25;
  if (c.newBest) xp += 15;
  if (c.mode === "daily") xp += 50;
  if (c.mode === "boss" && c.won) xp += 100;
  if (c.mode === "multi") xp += 10;
  let coins = c.correct + (c.won ? 10 : 0) + (c.newBest ? 5 : 0) + (c.mode === "daily" ? 20 : 0);
  if (c.total === 0) {
    xp = 0;
    coins = 0;
  }
  return { xp, coins, accuracy };
}

/** A calendar day in the player's own time zone offset (minutes east of UTC), as YYYY-MM-DD. */
export function dayKey(at: Date, offsetMinutes = 0) {
  return new Date(at.getTime() + offsetMinutes * 60_000).toISOString().slice(0, 10);
}

const prevDay = (key: string) => new Date(Date.parse(`${key}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** The streak after playing on `today`: same day keeps it, the next day adds one, a gap restarts at 1. */
export function nextStreak(streak: number, lastDay: string | null, today: string) {
  if (lastDay === today) return Math.max(1, streak);
  if (lastDay && prevDay(today) === lastDay) return streak + 1;
  return 1;
}

/** The streak as it shows today: broken if the last game was before yesterday. */
export function liveStreak(streak: number, lastDay: string | null, today: string) {
  if (!lastDay) return 0;
  return lastDay === today || prevDay(today) === lastDay ? streak : 0;
}

// ───────────── Badges ─────────────

export type BadgeContext = {
  gamesPlayed: number;
  level: number;
  streak: number;
  distinctGames: number;
  multiWins: number;
  missionsDone: number;
  dailiesDone: number;
  bossWins: number;
  perfectRounds: number;
  /** Topics with ≥ 20 answers at ≥ 80 % accuracy. */
  masteredTopics: string[];
};

/** icon names a glyph in components/arena/icons.tsx. */
export type Badge = { id: string; name: string; how: string; icon: string; test: (c: BadgeContext) => boolean };

export const BADGES: Badge[] = [
  { id: "first-game", name: "First steps", how: "Play your first game.", icon: "pad", test: (c) => c.gamesPlayed >= 1 },
  { id: "ten-games", name: "Regular", how: "Play 10 games.", icon: "ten", test: (c) => c.gamesPlayed >= 10 },
  { id: "fifty-games", name: "Arena veteran", how: "Play 50 games.", icon: "arena", test: (c) => c.gamesPlayed >= 50 },
  { id: "explorer", name: "Explorer", how: "Try 10 different games.", icon: "compass", test: (c) => c.distinctGames >= 10 },
  { id: "collector", name: "Cabinet collector", how: "Try 25 different games.", icon: "stick", test: (c) => c.distinctGames >= 25 },
  { id: "streak-3", name: "On a roll", how: "Play three days in a row.", icon: "flame", test: (c) => c.streak >= 3 },
  { id: "streak-7", name: "Week of fire", how: "Play seven days in a row.", icon: "comet", test: (c) => c.streak >= 7 },
  { id: "streak-30", name: "Unstoppable", how: "Play 30 days in a row.", icon: "volcano", test: (c) => c.streak >= 30 },
  { id: "level-5", name: "Rising star", how: "Reach level 5.", icon: "star", test: (c) => c.level >= 5 },
  { id: "level-10", name: "High achiver", how: "Reach level 10.", icon: "stars", test: (c) => c.level >= 10 },
  { id: "perfect", name: "Flawless", how: "Finish a round with every answer right.", icon: "gem", test: (c) => c.perfectRounds >= 1 },
  { id: "perfect-10", name: "Precision", how: "Finish 10 flawless rounds.", icon: "target", test: (c) => c.perfectRounds >= 10 },
  { id: "rival", name: "Rival", how: "Win a game against a friend.", icon: "hands", test: (c) => c.multiWins >= 1 },
  { id: "champion", name: "Champion", how: "Win 10 games against friends.", icon: "trophy", test: (c) => c.multiWins >= 10 },
  { id: "mission", name: "On a mission", how: "Finish a teacher's mission.", icon: "scroll", test: (c) => c.missionsDone >= 1 },
  { id: "daily", name: "Daily devotee", how: "Finish 7 daily challenges.", icon: "calendar", test: (c) => c.dailiesDone >= 7 },
  { id: "boss", name: "Boss slayer", how: "Beat an end-of-unit boss.", icon: "dragon", test: (c) => c.bossWins >= 1 },
  { id: "mastery-1", name: "Master of one", how: "Master a topic: 20 answers at 80 % or better.", icon: "book", test: (c) => c.masteredTopics.length >= 1 },
  { id: "mastery-5", name: "Polymath", how: "Master five topics.", icon: "books", test: (c) => c.masteredTopics.length >= 5 },
];

/** Topic mastery: enough answers, enough of them right. */
export const MASTERY = { answers: 20, accuracy: 0.8 };
export const isMastered = (correct: number, total: number) => total >= MASTERY.answers && correct / total >= MASTERY.accuracy;

/** Badges earned by this context that aren't in `have` yet. */
export function newBadges(c: BadgeContext, have: Set<string>) {
  return BADGES.filter((b) => !have.has(b.id) && b.test(c)).map((b) => b.id);
}

// ───────────── Avatar ─────────────

export type Avatar = { body: string; face: string; hat: string; trail: string };
export const DEFAULT_AVATAR: Avatar = { body: "sky", face: "smile", hat: "none", trail: "none" };

/** Avatar items: some free, some unlocked by level, some bought with coins. */
export const AVATAR_ITEMS: { slot: keyof Avatar; id: string; name: string; level?: number; coins?: number }[] = [
  { slot: "body", id: "sky", name: "Sky" },
  { slot: "body", id: "coral", name: "Coral" },
  { slot: "body", id: "mint", name: "Mint" },
  { slot: "body", id: "sun", name: "Sunshine", level: 3 },
  { slot: "body", id: "night", name: "Night", level: 6 },
  { slot: "body", id: "holo", name: "Iridescent", coins: 300 },
  { slot: "face", id: "smile", name: "Smile" },
  { slot: "face", id: "grin", name: "Grin" },
  { slot: "face", id: "focus", name: "Focused", level: 2 },
  { slot: "face", id: "star", name: "Star eyes", level: 5 },
  { slot: "face", id: "cool", name: "Shades", coins: 150 },
  { slot: "hat", id: "none", name: "No hat" },
  { slot: "hat", id: "cap", name: "Paper cap", level: 2 },
  { slot: "hat", id: "grad", name: "Graduation cap", level: 8 },
  { slot: "hat", id: "crown", name: "Boss crown", coins: 500 },
  { slot: "hat", id: "plane", name: "Paper plane", coins: 200 },
  { slot: "trail", id: "none", name: "No trail" },
  { slot: "trail", id: "sparks", name: "Sparks", level: 4 },
  { slot: "trail", id: "coins", name: "Coin shower", coins: 250 },
  { slot: "trail", id: "rainbow", name: "Glass rainbow", level: 12 },
];

export function canUseItem(item: (typeof AVATAR_ITEMS)[number], level: number, owned: Set<string>) {
  if (item.coins) return owned.has(`${item.slot}:${item.id}`);
  return !item.level || level >= item.level;
}

/** A friendly, anonymous gamer tag (leaderboards and multiplayer never show real names). */
export function gamerTag(seed: string) {
  const a = ["Swift", "Bright", "Bold", "Clever", "Lucky", "Rapid", "Sharp", "Steady", "Brave", "Keen", "Nimble", "Witty"];
  const b = ["Otter", "Falcon", "Panda", "Comet", "Fox", "Lynx", "Heron", "Koala", "Tiger", "Dolphin", "Raven", "Gecko"];
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `${a[h % a.length]} ${b[Math.floor(h / a.length) % b.length]} ${10 + (h % 90)}`;
}
