/**
 * The rules of a live "play with a friend" room, kept free of Cloudflare APIs so they can be
 * tested on their own. The Durable Object (cloudflare/arena-room.ts) stores a RoomState, feeds
 * every join, message, disconnect and alarm through these functions and broadcasts the result.
 *
 * Both players play the same game on the same questions (same seed) at the same time; the room
 * keeps the lobby, the ready-up countdown, the shared clock, live scores, reactions and rematches.
 */

export const COUNTDOWN_MS = 3000;
/** How long a player may drop out mid-game before the other one wins. */
export const FORFEIT_MS = 20_000;
/** At most one reaction per player in this window. */
export const REACTION_GAP_MS = 1500;
export const REACTIONS = ["clap", "fire", "wow"] as const;
export type Reaction = (typeof REACTIONS)[number];

export type Avatar = { body: string; face: string; hat: string; trail: string };

export type Seat = {
  id: string;
  tag: string;
  avatar: Avatar;
  host: boolean;
  ready: boolean;
  connected: boolean;
  /** When they dropped out (ms), while disconnected. */
  leftAt: number | null;
  score: number;
  correct: number;
  total: number;
  done: boolean;
  wantsRematch: boolean;
  lastReactAt: number;
};

export type Phase = "lobby" | "countdown" | "playing" | "over";

export type RoomState = {
  code: string;
  gameId: string;
  /** Length of one game on the shared clock. */
  seconds: number;
  phase: Phase;
  /** 0 for the first game; each rematch adds one (and plays new questions). */
  round: number;
  seats: Seat[];
  startsAt: number | null;
  endsAt: number | null;
  /** Player id, "draw", or null while undecided. */
  winner: string | null;
  /** Why the game ended: both finished, time ran out, or someone left. */
  reason: "finished" | "time" | "forfeit" | null;
};

export type Player = { id: string; tag: string; avatar: Avatar; host: boolean };

export type ClientMsg =
  | { t: "ready"; ready: boolean }
  | { t: "progress"; score: number; correct: number; total: number }
  | { t: "done"; score: number; correct: number; total: number }
  | { t: "react"; r: Reaction }
  | { t: "rematch" };

export type ServerMsg = { t: "state"; state: PublicState; now: number } | { t: "react"; from: string; r: Reaction } | { t: "error"; message: string };

export type PublicState = Omit<RoomState, "seats"> & { seats: Omit<Seat, "lastReactAt" | "leftAt">[] };

export type Step = {
  state: RoomState;
  /** Messages for everyone in the room. */
  broadcast: ServerMsg[];
  /** A reply to the sender only. */
  reply?: ServerMsg;
  /** When the room next needs waking (countdown end, clock end, forfeit check); null clears it. */
  alarm?: number | null;
};

export function newRoom(code: string, gameId: string, seconds: number): RoomState {
  return { code, gameId, seconds: clampSeconds(seconds), phase: "lobby", round: 0, seats: [], startsAt: null, endsAt: null, winner: null, reason: null };
}

const clampSeconds = (s: number) => Math.max(30, Math.min(600, Math.round(Number(s) || 90)));
const num = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));

export function publicState(s: RoomState): PublicState {
  return {
    ...s,
    seats: s.seats.map((x) => ({ id: x.id, tag: x.tag, avatar: x.avatar, host: x.host, ready: x.ready, connected: x.connected, score: x.score, correct: x.correct, total: x.total, done: x.done, wantsRematch: x.wantsRematch })),
  };
}

const stateMsg = (s: RoomState, now: number): ServerMsg => ({ t: "state", state: publicState(s), now });

function freshSeat(p: Player): Seat {
  return { ...p, ready: false, connected: true, leftAt: null, score: 0, correct: 0, total: 0, done: false, wantsRematch: false, lastReactAt: 0 };
}

/** A player connects (or reconnects). Two seats only: the host and the friend who joined first. */
export function join(s: RoomState, p: Player, now: number): Step {
  const seats = s.seats.map((x) => ({ ...x }));
  const mine = seats.find((x) => x.id === p.id);
  if (mine) {
    mine.connected = true;
    mine.leftAt = null;
    mine.tag = p.tag;
    mine.avatar = p.avatar;
  } else {
    if (seats.length >= 2) return { state: s, broadcast: [], reply: { t: "error", message: "This game already has two players." } };
    seats.push(freshSeat(p));
    seats.sort((a, b) => Number(b.host) - Number(a.host));
  }
  const state = { ...s, seats };
  return { state, broadcast: [stateMsg(state, now)], alarm: nextAlarm(state) };
}

/** A player's connection closed. Mid-game, they have FORFEIT_MS to come back. */
export function leave(s: RoomState, playerId: string, now: number): Step {
  const seats = s.seats.map((x) => (x.id === playerId ? { ...x, connected: false, leftAt: now, ready: s.phase === "lobby" ? false : x.ready } : x));
  let state: RoomState = { ...s, seats };
  // Leaving the countdown cancels it.
  if (state.phase === "countdown") state = { ...state, phase: "lobby", startsAt: null, endsAt: null };
  return { state, broadcast: [stateMsg(state, now)], alarm: nextAlarm(state) };
}

export function message(s: RoomState, playerId: string, msg: ClientMsg, now: number): Step {
  const me = s.seats.find((x) => x.id === playerId);
  if (!me) return { state: s, broadcast: [], reply: { t: "error", message: "You're not in this game." } };
  const patch = (fn: (x: Seat) => Seat) => s.seats.map((x) => (x.id === playerId ? fn({ ...x }) : x));

  switch (msg?.t) {
    case "ready": {
      if (s.phase !== "lobby") return { state: s, broadcast: [] };
      let state: RoomState = { ...s, seats: patch((x) => ({ ...x, ready: Boolean(msg.ready) })) };
      if (state.seats.length === 2 && state.seats.every((x) => x.ready && x.connected)) state = startCountdown(state, now);
      return { state, broadcast: [stateMsg(state, now)], alarm: nextAlarm(state) };
    }
    case "progress":
    case "done": {
      if (s.phase !== "playing" || me.done) return { state: s, broadcast: [] };
      const score = num(msg.score, 1_000_000);
      const total = num(msg.total, 500);
      const correct = Math.min(num(msg.correct, 500), total);
      let state: RoomState = { ...s, seats: patch((x) => ({ ...x, score, correct, total, done: msg.t === "done" })) };
      if (state.seats.every((x) => x.done)) state = finish(state, "finished");
      return { state, broadcast: [stateMsg(state, now)], alarm: nextAlarm(state) };
    }
    case "react": {
      if (!REACTIONS.includes(msg.r) || now - me.lastReactAt < REACTION_GAP_MS) return { state: s, broadcast: [] };
      const state = { ...s, seats: patch((x) => ({ ...x, lastReactAt: now })) };
      return { state, broadcast: [{ t: "react", from: playerId, r: msg.r }] };
    }
    case "rematch": {
      if (s.phase !== "over") return { state: s, broadcast: [] };
      let state: RoomState = { ...s, seats: patch((x) => ({ ...x, wantsRematch: true })) };
      if (state.seats.length === 2 && state.seats.every((x) => x.wantsRematch && x.connected)) {
        state = {
          ...state,
          round: state.round + 1,
          winner: null,
          reason: null,
          seats: state.seats.map((x) => ({ ...x, ready: true, score: 0, correct: 0, total: 0, done: false, wantsRematch: false })),
        };
        state = startCountdown(state, now);
      }
      return { state, broadcast: [stateMsg(state, now)], alarm: nextAlarm(state) };
    }
    default:
      return { state: s, broadcast: [], reply: { t: "error", message: "Unknown message." } };
  }
}

/** The room's alarm fired: start the game after the countdown, end it on time, or settle a forfeit. */
export function tick(s: RoomState, now: number): Step {
  let state = s;
  if (state.phase === "countdown" && state.startsAt != null && now >= state.startsAt) state = { ...state, phase: "playing" };
  if (state.phase === "playing") {
    const gone = state.seats.find((x) => !x.connected && x.leftAt != null && now - x.leftAt >= FORFEIT_MS);
    if (gone) state = finish(state, "forfeit", gone.id);
    else if (state.endsAt != null && now >= state.endsAt) state = finish(state, "time");
  }
  if (state === s) return { state, broadcast: [], alarm: nextAlarm(state) };
  return { state, broadcast: [stateMsg(state, now)], alarm: nextAlarm(state) };
}

function startCountdown(s: RoomState, now: number): RoomState {
  const startsAt = now + COUNTDOWN_MS;
  return { ...s, phase: "countdown", startsAt, endsAt: startsAt + s.seconds * 1000, winner: null, reason: null };
}

function finish(s: RoomState, reason: "finished" | "time" | "forfeit", loser?: string): RoomState {
  const [a, b] = s.seats;
  let winner: string | null = "draw";
  if (reason === "forfeit" && loser) winner = s.seats.find((x) => x.id !== loser)?.id ?? "draw";
  else if (a && b && a.score !== b.score) winner = a.score > b.score ? a.id : b.id;
  return { ...s, phase: "over", winner, reason, seats: s.seats.map((x) => ({ ...x, done: true, ready: false, wantsRematch: false })) };
}

/** The next moment the room must wake up, if any. */
export function nextAlarm(s: RoomState): number | null {
  if (s.phase === "countdown") return s.startsAt;
  if (s.phase !== "playing") return null;
  const forfeits = s.seats.filter((x) => !x.connected && x.leftAt != null).map((x) => (x.leftAt as number) + FORFEIT_MS);
  const times = [s.endsAt ?? Infinity, ...forfeits];
  const at = Math.min(...times);
  return Number.isFinite(at) ? at : null;
}

/** The seed both players' questions come from in a given round. */
export const roundSeed = (seed: number, round: number) => `${seed.toString(36)}-${round}`;

/** Seconds on the shared clock for a game: quick games get 90 s, long ones 4 minutes. */
export const roomSeconds = (length: "quick" | "long") => (length === "quick" ? 90 : 240);
