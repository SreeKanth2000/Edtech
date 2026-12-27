import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/*
 * Play with a friend: a student makes an invite for a multiplayer game; the friend who opens the
 * link first takes the second seat (registered or after signing up). The live room (a Durable
 * Object) runs the rules in room-core: lobby, ready-up countdown, shared clock, live scores,
 * reactions, rematch and forfeits. The browser connects with a short-lived signed ticket.
 */

let db: Db;
let close: () => void;

vi.mock("@/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db")>()), getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("server-only", () => ({}));

const core = await import("@/lib/arena/room-core");
const { signTicket, verifyTicket } = await import("@/lib/arena/ticket");
const { canEnterArenaRoom } = await import("@/lib/permissions");
const { createRoom, joinRoom, roomItems, roomTicket, myRooms, liveGame } = await import("@/lib/arena/rooms");
const { ensureArenaContent, saveSession } = await import("@/lib/arena/data");
const { eq } = await import("drizzle-orm");

const stu = (id: string) => ({ id, role: "student" as t.Role });
const AV = { body: "sky", face: "smile", hat: "none", trail: "none" };
const P = (id: string, host = false) => ({ id, tag: id.toUpperCase(), avatar: AV, host });
const SECRET = "test-secret";

beforeAll(async () => {
  ({ db, close } = await freshDb());
  for (const [id, role] of [["h", "student"], ["g", "student"], ["x", "student"], ["blk", "student"], ["tch", "teacher"]] as const) {
    await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
    await db.insert(t.profiles).values({ id, role, fullName: id.toUpperCase() });
    if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
    else await db.insert(t.students).values({ profileId: id });
  }
  await ensureArenaContent(db);
});
afterAll(() => close());

describe("room rules (room-core)", () => {
  const T0 = 1_000_000;
  const lobby = () => {
    let s = core.newRoom("ABCDEF", "speed-round", 90);
    s = core.join(s, P("h", true), T0).state;
    s = core.join(s, P("g"), T0).state;
    return s;
  };

  it("seats the host and one friend; a third player is turned away", () => {
    const s = lobby();
    expect(s.seats.map((x) => x.id)).toEqual(["h", "g"]);
    const third = core.join(s, P("x"), T0);
    expect(third.reply).toEqual({ t: "error", message: "This game already has two players." });
    expect(third.state.seats).toHaveLength(2);
  });

  it("starts a 3-second countdown when both are ready, then the shared clock", () => {
    let s = lobby();
    s = core.message(s, "h", { t: "ready", ready: true }, T0).state;
    expect(s.phase).toBe("lobby");
    const step = core.message(s, "g", { t: "ready", ready: true }, T0 + 10);
    expect(step.state.phase).toBe("countdown");
    expect(step.alarm).toBe(T0 + 10 + core.COUNTDOWN_MS);
    expect(step.state.endsAt).toBe(T0 + 10 + core.COUNTDOWN_MS + 90_000);
    const go = core.tick(step.state, T0 + 10 + core.COUNTDOWN_MS);
    expect(go.state.phase).toBe("playing");
    expect(go.alarm).toBe(step.state.endsAt);
  });

  const playing = () => {
    let s = lobby();
    s = core.message(s, "h", { t: "ready", ready: true }, T0).state;
    s = core.message(s, "g", { t: "ready", ready: true }, T0).state;
    return core.tick(s, T0 + core.COUNTDOWN_MS).state;
  };

  it("shares live scores and picks the higher score when both finish", () => {
    let s = playing();
    s = core.message(s, "h", { t: "progress", score: 400, correct: 3, total: 4 }, T0 + 5000).state;
    expect(core.publicState(s).seats[0].score).toBe(400);
    s = core.message(s, "h", { t: "done", score: 900, correct: 6, total: 8 }, T0 + 60_000).state;
    expect(s.phase).toBe("playing");
    const end = core.message(s, "g", { t: "done", score: 700, correct: 5, total: 8 }, T0 + 61_000);
    expect(end.state.phase).toBe("over");
    expect(end.state.winner).toBe("h");
    expect(end.state.reason).toBe("finished");
    expect(end.alarm).toBeNull();
  });

  it("ends on the shared clock, and a tie is a draw", () => {
    let s = playing();
    s = core.message(s, "h", { t: "progress", score: 500, correct: 4, total: 4 }, T0 + 9000).state;
    s = core.message(s, "g", { t: "progress", score: 500, correct: 4, total: 5 }, T0 + 9000).state;
    const end = core.tick(s, s.endsAt!);
    expect(end.state.phase).toBe("over");
    expect(end.state.reason).toBe("time");
    expect(end.state.winner).toBe("draw");
  });

  it("ignores impossible numbers and a finished player's later messages", () => {
    let s = playing();
    s = core.message(s, "g", { t: "progress", score: -50, correct: 99, total: 3 }, T0 + 4000).state;
    const g = s.seats.find((x) => x.id === "g")!;
    expect(g.score).toBe(0);
    expect(g.correct).toBe(3);
    s = core.message(s, "g", { t: "done", score: 100, correct: 1, total: 3 }, T0 + 5000).state;
    s = core.message(s, "g", { t: "progress", score: 99999, correct: 3, total: 3 }, T0 + 6000).state;
    expect(s.seats.find((x) => x.id === "g")!.score).toBe(100);
  });

  it("gives the win to the player who stays when the other is gone for 20 seconds", () => {
    let s = playing();
    s = core.message(s, "g", { t: "progress", score: 800, correct: 6, total: 6 }, T0 + 9000).state;
    const left = core.leave(s, "g", T0 + 10_000);
    expect(left.alarm).toBe(T0 + 10_000 + core.FORFEIT_MS);
    expect(core.tick(left.state, T0 + 15_000).state.phase).toBe("playing");
    const end = core.tick(left.state, T0 + 10_000 + core.FORFEIT_MS);
    expect(end.state.winner).toBe("h");
    expect(end.state.reason).toBe("forfeit");
  });

  it("lets a player reconnect in time without losing", () => {
    let s = playing();
    s = core.leave(s, "g", T0 + 10_000).state;
    s = core.join(s, P("g"), T0 + 15_000).state;
    expect(s.seats.find((x) => x.id === "g")!.connected).toBe(true);
    expect(core.tick(s, T0 + 40_000).state.phase).toBe("playing");
  });

  it("cancels the countdown if someone leaves during it", () => {
    let s = lobby();
    s = core.message(s, "h", { t: "ready", ready: true }, T0).state;
    s = core.message(s, "g", { t: "ready", ready: true }, T0).state;
    const left = core.leave(s, "g", T0 + 1000);
    expect(left.state.phase).toBe("lobby");
    expect(left.alarm).toBeNull();
  });

  it("allows only the three preset reactions, at most one every 1.5 seconds", () => {
    let s = lobby();
    const first = core.message(s, "h", { t: "react", r: "fire" }, T0);
    expect(first.broadcast).toEqual([{ t: "react", from: "h", r: "fire" }]);
    s = first.state;
    expect(core.message(s, "h", { t: "react", r: "clap" }, T0 + 500).broadcast).toEqual([]);
    expect(core.message(s, "h", { t: "react", r: "clap" }, T0 + 1600).broadcast).toHaveLength(1);
    expect(core.message(s, "h", { t: "react", r: "lol" as never }, T0 + 9000).broadcast).toEqual([]);
  });

  it("plays a rematch on new questions only when both say yes", () => {
    let s = playing();
    s = core.tick(s, s.endsAt!).state;
    s = core.message(s, "h", { t: "rematch" }, T0 + 100_000).state;
    expect(s.phase).toBe("over");
    const again = core.message(s, "g", { t: "rematch" }, T0 + 101_000);
    expect(again.state.phase).toBe("countdown");
    expect(again.state.round).toBe(1);
    expect(again.state.seats.every((x) => x.score === 0 && !x.done)).toBe(true);
    expect(core.roundSeed(42, 1)).not.toBe(core.roundSeed(42, 0));
  });

  it("never sends internal timing fields to the browser", () => {
    const pub = core.publicState(lobby());
    expect(pub.seats[0]).not.toHaveProperty("lastReactAt");
    expect(pub.seats[0]).not.toHaveProperty("leftAt");
  });
});

describe("tickets", () => {
  const base = { code: "ABCDEF", pid: "h", tag: "H", avatar: AV, host: true, gameId: "speed-round", seconds: 90, exp: Date.now() + 60_000 };

  it("accepts a genuine, current ticket for its own room only", async () => {
    const tk = await signTicket(base, SECRET);
    expect((await verifyTicket(tk, SECRET, "ABCDEF"))?.pid).toBe("h");
    expect(await verifyTicket(tk, SECRET, "ZZZZZZ")).toBeNull();
    expect(await verifyTicket(tk, "other-secret", "ABCDEF")).toBeNull();
  });

  it("rejects expired and tampered tickets", async () => {
    expect(await verifyTicket(await signTicket({ ...base, exp: Date.now() - 1 }, SECRET), SECRET, "ABCDEF")).toBeNull();
    const tk = await signTicket(base, SECRET);
    const [body, sig] = tk.split(".");
    const forged = btoa(JSON.stringify({ ...base, pid: "g" })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(await verifyTicket(`${forged}.${sig}`, SECRET, "ABCDEF")).toBeNull();
    expect(await verifyTicket(`${body}.`, SECRET, "ABCDEF")).toBeNull();
    expect(await verifyTicket("nonsense", SECRET, "ABCDEF")).toBeNull();
  });
});

describe("canEnterArenaRoom", () => {
  const room = { hostId: "h", guestId: null as string | null, status: "open", expiresAt: new Date(Date.now() + 3_600_000) };
  it("lets the host and the friend back in, and any student take a free seat", () => {
    expect(canEnterArenaRoom(stu("h"), room, { blocksInvites: false })).toBe("host");
    expect(canEnterArenaRoom(stu("g"), room, { blocksInvites: false })).toBe("join");
    expect(canEnterArenaRoom(stu("g"), { ...room, guestId: "g" }, { blocksInvites: false })).toBe("guest");
  });
  it("refuses teachers, a taken seat, expired or closed rooms, and students who block invites", () => {
    expect(canEnterArenaRoom({ id: "tch", role: "teacher" }, room, { blocksInvites: false })).toBeNull();
    expect(canEnterArenaRoom(null, room, { blocksInvites: false })).toBeNull();
    expect(canEnterArenaRoom(stu("x"), { ...room, guestId: "g" }, { blocksInvites: false })).toBeNull();
    expect(canEnterArenaRoom(stu("x"), { ...room, expiresAt: new Date(Date.now() - 1) }, { blocksInvites: false })).toBeNull();
    expect(canEnterArenaRoom(stu("x"), { ...room, status: "closed" }, { blocksInvites: false })).toBeNull();
    expect(canEnterArenaRoom(stu("x"), room, { blocksInvites: true })).toBeNull();
  });
});

describe("invites in the database", () => {
  it("only makes invites for multiplayer games, for students", async () => {
    expect(liveGame("speed-round")).toBeTruthy();
    await expect(createRoom(db, stu("h"), { gameId: "word-search", subject: "economics", level: "igcse" })).rejects.toThrow("can't be played with a friend");
    await expect(createRoom(db, { id: "tch", role: "teacher" }, { gameId: "speed-round", subject: "economics", level: "igcse" })).rejects.toThrow("for students");
    await expect(createRoom(db, stu("h"), { gameId: "speed-round", subject: "history", level: "igcse" })).rejects.toThrow("subject");
  });

  it("gives the second seat to the first friend, and turns away the next", async () => {
    const code = await createRoom(db, stu("h"), { gameId: "speed-round", subject: "economics", level: "igcse" });
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect((await joinRoom(db, stu("h"), code)).seat).toBe("host");
    expect((await joinRoom(db, stu("g"), code)).seat).toBe("guest");
    expect((await joinRoom(db, stu("g"), code)).seat).toBe("guest");
    await expect(joinRoom(db, stu("x"), code)).rejects.toThrow("already took this seat");
    await expect(joinRoom(db, stu("x"), "NOPE12")).rejects.toThrow("isn't right");
  });

  it("respects a student's choice to block invites", async () => {
    await db.insert(t.arenaPlayers).values({ profileId: "blk", gamerTag: "Blocker", blockInvites: true }).onConflictDoUpdate({ target: t.arenaPlayers.profileId, set: { blockInvites: true } });
    const code = await createRoom(db, stu("h"), { gameId: "speed-round", subject: "economics", level: "igcse" });
    await expect(joinRoom(db, stu("blk"), code)).rejects.toThrow("turned off game invites");
  });

  it("refuses expired invites", async () => {
    const code = await createRoom(db, stu("h"), { gameId: "speed-round", subject: "economics", level: "igcse" }, new Date(Date.now() - 48 * 3_600_000));
    await expect(joinRoom(db, stu("x"), code)).rejects.toThrow("expired");
  });

  it("gives both players exactly the same questions for a round, and new ones for a rematch", async () => {
    const code = await createRoom(db, stu("h"), { gameId: "speed-round", subject: "economics", level: "igcse" });
    await joinRoom(db, stu("g"), code);
    const a = await roomItems(db, stu("h"), code, 0);
    const b = await roomItems(db, stu("g"), code, 0);
    expect(a.items.length).toBeGreaterThan(5);
    expect(b.items.map((i) => i.id)).toEqual(a.items.map((i) => i.id));
    const c = await roomItems(db, stu("h"), code, 1);
    expect(c.items.map((i) => i.id)).not.toEqual(a.items.map((i) => i.id));
    await expect(roomItems(db, stu("x"), code, 0)).rejects.toThrow();
  });

  it("signs a ticket only for players in the room", async () => {
    const code = await createRoom(db, stu("h"), { gameId: "speed-round", subject: "economics", level: "igcse" });
    const tk = await roomTicket(db, stu("h"), code, SECRET);
    const seat = await verifyTicket(tk, SECRET, code);
    expect(seat).toMatchObject({ pid: "h", host: true, gameId: "speed-round", seconds: 90 });
    await joinRoom(db, stu("g"), code);
    await expect(roomTicket(db, stu("x"), code, SECRET)).rejects.toThrow();
  });

  it("keeps at most five open invites per host, closing the oldest", async () => {
    for (let i = 0; i < 6; i++) await createRoom(db, stu("x"), { gameId: "speed-round", subject: "economics", level: "igcse" }, new Date(Date.now() + i * 1000));
    const open = await db.select().from(t.arenaRooms).where(eq(t.arenaRooms.hostId, "x")).all();
    expect(open.filter((r) => r.status === "open")).toHaveLength(5);
    expect((await myRooms(db, stu("x"))).length).toBeGreaterThanOrEqual(5);
  });

  it("counts a live win in the gamer profile, never in grades", async () => {
    const before = await db.select().from(t.arenaPlayers).where(eq(t.arenaPlayers.profileId, "g")).get();
    await saveSession(db, stu("g"), { gameId: "speed-round", subject: "economics", level: "igcse", mode: "multi", correct: 6, total: 8, score: 900, durationMs: 60_000, won: true });
    const after = await db.select().from(t.arenaPlayers).where(eq(t.arenaPlayers.profileId, "g")).get();
    expect(after!.multiWins).toBe((before?.multiWins ?? 0) + 1);
    expect(await db.select().from(t.assessmentAttempts).all()).toHaveLength(0);
  });
});
