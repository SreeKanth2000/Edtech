import "server-only";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import type { Db } from "@/db";
import { t } from "@/db";
import { canEnterArenaRoom, canPlayArena, type Actor } from "@/lib/permissions";
import { isLevel, isSubject, type Level, type Subject } from "./content";
import { ArenaError, ensurePlayer, loadItems } from "./data";
import { gameById } from "./games";
import { PLAYABLE } from "./playable";
import { roomSeconds, roundSeed } from "./room-core";
import { signTicket, TICKET_TTL_MS } from "./ticket";
import { topicById } from "./topics";

/** Invite codes: no 0/O or 1/I/L, so they read aloud and type cleanly. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_TTL_MS = 24 * 3600_000;
/** Open rooms a student may host at once; making another closes the oldest. */
const MAX_OPEN = 5;

export const isRoomCode = (c: unknown): c is string => typeof c === "string" && /^[A-HJ-NP-Z2-9]{6}$/.test(c);

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** Games that can be played live: marked multiplayer, playable, and with questions to share. */
export const liveGame = (id: string) => {
  const g = gameById.get(id);
  return g && g.multiplayer && !g.hidden && PLAYABLE.has(g.id) && g.accepts.length ? g : null;
};

export async function createRoom(db: Db, actor: Actor, input: { gameId: string; subject: string; level: string; topic?: string | null }, now = new Date()) {
  if (!canPlayArena(actor)) throw new ArenaError("Brain Arena is for students.");
  const game = liveGame(input.gameId);
  if (!game) throw new ArenaError("That game can't be played with a friend yet.");
  if (!isSubject(input.subject) || !game.subjects.includes(input.subject)) throw new ArenaError("Choose a subject this game covers.");
  if (!isLevel(input.level)) throw new ArenaError("Choose a level.");
  const topic = input.topic && topicById.get(input.topic)?.subject === input.subject ? input.topic : null;
  await ensurePlayer(db, actor!.id);

  const R = t.arenaRooms;
  const open = await db
    .select({ code: R.code })
    .from(R)
    .where(and(eq(R.hostId, actor!.id), eq(R.status, "open")))
    .orderBy(desc(R.createdAt))
    .all();
  for (const old of open.slice(MAX_OPEN - 1)) await db.update(R).set({ status: "closed" }).where(eq(R.code, old.code));

  for (let tries = 0; tries < 5; tries++) {
    const code = newCode();
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const inserted = await db
      .insert(R)
      .values({ code, hostId: actor!.id, gameId: game.id, subject: input.subject, level: input.level, topic, seed, status: "open", createdAt: now, expiresAt: new Date(now.getTime() + ROOM_TTL_MS) })
      .onConflictDoNothing()
      .returning({ code: R.code });
    if (inserted.length) return code;
  }
  throw new ArenaError("Couldn't make an invite. Try again.");
}

async function blocks(db: Db, id: string) {
  return Boolean((await db.select({ b: t.arenaPlayers.blockInvites }).from(t.arenaPlayers).where(eq(t.arenaPlayers.profileId, id)).get())?.b);
}

/**
 * Takes the friend's seat if it is free. Returns the room and who the actor is in it.
 * The update only succeeds while the seat is empty, so two friends can't both get in.
 */
export async function joinRoom(db: Db, actor: Actor, code: string, now = new Date()) {
  if (!canPlayArena(actor)) throw new ArenaError("Brain Arena is for students.");
  if (!isRoomCode(code)) throw new ArenaError("That invite link isn't right. Ask your friend to send it again.");
  const R = t.arenaRooms;
  const room = await db.select().from(R).where(eq(R.code, code)).get();
  if (!room) throw new ArenaError("That invite link isn't right. Ask your friend to send it again.");
  const blocked = room.hostId !== actor!.id && room.guestId !== actor!.id ? await blocks(db, actor!.id) : false;
  const seat = canEnterArenaRoom(actor, room, { blocksInvites: blocked, now });
  if (!seat) {
    if (blocked) throw new ArenaError("You've turned off game invites. Turn them back on in your Gamer profile to join.");
    if (room.guestId) throw new ArenaError("Someone else already took this seat. Ask your friend for a new invite.");
    throw new ArenaError("This invite has expired. Ask your friend for a new one.");
  }
  if (seat === "join") {
    await ensurePlayer(db, actor!.id);
    const took = await db
      .update(R)
      .set({ guestId: actor!.id })
      .where(and(eq(R.code, code), isNull(R.guestId)))
      .returning({ code: R.code });
    if (!took.length) throw new ArenaError("Someone else already took this seat. Ask your friend for a new invite.");
    return { room: { ...room, guestId: actor!.id }, seat: "guest" as const };
  }
  return { room, seat };
}

/** Everything the room page shows: game, subject, level, topic and both players. */
export async function roomView(db: Db, actor: Actor, code: string, now = new Date()) {
  const { room, seat } = await joinRoom(db, actor, code, now);
  const game = liveGame(room.gameId);
  if (!game) throw new ArenaError("That game can't be played with a friend any more.");
  const ids = [room.hostId, room.guestId].filter((x): x is string => Boolean(x));
  const players = await Promise.all(ids.map((id) => ensurePlayer(db, id)));
  const tagOf = (id: string | null) => players.find((p) => p.profileId === id);
  return {
    code: room.code,
    seat,
    game,
    subject: room.subject as Subject,
    level: room.level as Level,
    topic: room.topic,
    seed: room.seed,
    seconds: roomSeconds(game.length),
    expiresAt: room.expiresAt,
    host: { id: room.hostId, tag: tagOf(room.hostId)?.gamerTag ?? "Host", avatar: tagOf(room.hostId)?.avatar },
    guest: room.guestId ? { id: room.guestId, tag: tagOf(room.guestId)?.gamerTag ?? "Friend", avatar: tagOf(room.guestId)?.avatar } : null,
  };
}

/** A signed pass to the room's live connection, for a player who is in it. */
export async function roomTicket(db: Db, actor: Actor, code: string, secret: string, now = new Date()) {
  const v = await roomView(db, actor, code, now);
  const me = await ensurePlayer(db, actor!.id);
  return signTicket(
    { code: v.code, pid: actor!.id, tag: me.gamerTag, avatar: me.avatar, host: v.seat === "host", gameId: v.game.id, seconds: v.seconds, exp: now.getTime() + TICKET_TTL_MS },
    secret,
  );
}

/** The questions for one round: the same for both players (same seed), loaded on the server. */
export async function roomItems(db: Db, actor: Actor, code: string, round: number, now = new Date()) {
  const v = await roomView(db, actor, code, now);
  const r = Math.max(0, Math.min(999, Math.floor(Number(round) || 0)));
  const seed = roundSeed(v.seed, r);
  const items = await loadItems(db, { subject: v.subject, level: v.level, topic: v.topic, types: v.game.accepts, only: v.game.only, seed, limit: 80 });
  return { seed, items };
}

/** The actor's recent rooms, hosted or joined, newest first. */
export async function myRooms(db: Db, actor: Actor, now = new Date()) {
  if (!canPlayArena(actor)) return [];
  const R = t.arenaRooms;
  const rows = await db
    .select()
    .from(R)
    .where(or(eq(R.hostId, actor!.id), eq(R.guestId, actor!.id)))
    .orderBy(desc(R.createdAt))
    .limit(8)
    .all();
  return rows.map((r) => ({
    code: r.code,
    gameId: r.gameId,
    subject: r.subject,
    level: r.level,
    topic: r.topic,
    hosting: r.hostId === actor!.id,
    hasFriend: Boolean(r.guestId),
    live: r.status !== "closed" && r.expiresAt.getTime() > now.getTime(),
    createdAt: r.createdAt,
  }));
}
