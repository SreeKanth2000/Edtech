import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The live room's Durable Object, run against a stand-in for the Workers runtime (sockets,
 * storage, alarms), so its wiring is tested on any machine: who is connected, what is stored,
 * what is broadcast and when it wakes up. The game rules themselves are tested in arena-rooms.
 */

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

class FakeSocket {
  sent: unknown[] = [];
  closed: number | null = null;
  att: unknown = null;
  send(text: string) {
    this.sent.push(JSON.parse(text));
  }
  close(code: number) {
    this.closed = code;
  }
  serializeAttachment(v: unknown) {
    this.att = v;
  }
  deserializeAttachment() {
    return this.att;
  }
  last<T = Record<string, unknown>>(type = "state") {
    return [...this.sent].reverse().find((m) => (m as { t: string }).t === type) as T | undefined;
  }
}

function fakeCtx() {
  const sockets: FakeSocket[] = [];
  const store = new Map<string, unknown>();
  let alarm: number | null = null;
  return {
    sockets,
    get alarm() {
      return alarm;
    },
    acceptWebSocket: (ws: FakeSocket) => sockets.push(ws),
    getWebSockets: () => sockets.filter((s) => s.closed == null),
    storage: {
      get: async (k: string) => structuredClone(store.get(k)),
      put: async (k: string, v: unknown) => void store.set(k, structuredClone(v)),
      setAlarm: async (at: number) => void (alarm = at),
      deleteAlarm: async () => void (alarm = null),
    },
  };
}

const AV = { body: "sky", face: "smile", hat: "none", trail: "none" };
const seat = (pid: string, host = false) => ({ code: "ABCDEF", pid, tag: pid.toUpperCase(), avatar: AV, host, gameId: "speed-round", seconds: 90, exp: Date.now() + 60_000 });

let pairs: FakeSocket[][] = [];
const RealResponse = globalThis.Response;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  pairs = [];
  // The runtime's WebSocketPair and 101 responses, which Node doesn't have.
  (globalThis as Record<string, unknown>).WebSocketPair = function () {
    const p = [new FakeSocket(), new FakeSocket()];
    pairs.push(p);
    return { 0: p[0], 1: p[1] };
  };
  (globalThis as Record<string, unknown>).Response = class {
    status: number;
    webSocket: unknown;
    constructor(_b: unknown, init: { status: number; webSocket?: unknown }) {
      this.status = init.status;
      this.webSocket = init.webSocket;
    }
  };
});
afterEach(() => {
  vi.useRealTimers();
  globalThis.Response = RealResponse;
});

// Loaded by a path the app's type-check doesn't follow: the file uses Workers-only types and is
// checked by cloudflare/tsconfig.json instead.
type Room = {
  fetch(req: Request): Promise<unknown>;
  webSocketMessage(ws: unknown, msg: string): Promise<void>;
  webSocketClose(ws: unknown, code?: number, reason?: string, clean?: boolean): Promise<void>;
  alarm(): Promise<void>;
};
const ROOM_MODULE = "../cloudflare/arena-room";
const { ArenaRoom } = (await import(/* @vite-ignore */ ROOM_MODULE)) as { ArenaRoom: new (ctx: unknown, env: unknown) => Room };

async function connect(room: InstanceType<typeof ArenaRoom>, pid: string, host = false) {
  const res = (await room.fetch(new Request("https://x/api/arena/room/ABCDEF", { headers: { upgrade: "websocket", "x-ha-seat": JSON.stringify(seat(pid, host)) } }))) as unknown as { status: number };
  expect(res.status).toBe(101);
  return pairs[pairs.length - 1][1]; // the server end the room keeps
}

describe("ArenaRoom Durable Object", () => {
  it("refuses plain requests and requests without a checked seat", async () => {
    const room = new ArenaRoom(fakeCtx() as never, {} as never);
    expect(((await room.fetch(new Request("https://x/"))) as unknown as { status: number }).status).toBe(426);
    expect(((await room.fetch(new Request("https://x/", { headers: { upgrade: "websocket" } }))) as unknown as { status: number }).status).toBe(403);
  });

  it("runs a whole game: lobby, ready, countdown alarm, live scores, result", async () => {
    const ctx = fakeCtx();
    const room = new ArenaRoom(ctx as never, {} as never);
    const h = await connect(room, "h", true);
    const g = await connect(room, "g");
    const state = (ws: FakeSocket) => ws.last<{ state: { phase: string; seats: { id: string; score: number }[]; winner: string | null } }>()!.state;
    expect(state(h).seats.map((x) => x.id)).toEqual(["h", "g"]);

    await room.webSocketMessage(h as never, JSON.stringify({ t: "ready", ready: true }));
    await room.webSocketMessage(g as never, JSON.stringify({ t: "ready", ready: true }));
    expect(state(g).phase).toBe("countdown");
    expect(ctx.alarm).toBe(1_000_000 + 3000);

    vi.setSystemTime(1_003_000);
    await room.alarm();
    expect(state(h).phase).toBe("playing");
    expect(ctx.alarm).toBe(1_003_000 + 90_000);

    await room.webSocketMessage(g as never, JSON.stringify({ t: "progress", score: 300, correct: 2, total: 2 }));
    expect(state(h).seats.find((x) => x.id === "g")!.score).toBe(300);

    await room.webSocketMessage(h as never, JSON.stringify({ t: "done", score: 200, correct: 1, total: 3 }));
    await room.webSocketMessage(g as never, JSON.stringify({ t: "done", score: 500, correct: 4, total: 4 }));
    expect(state(h).phase).toBe("over");
    expect(state(h).winner).toBe("g");
    expect(ctx.alarm).toBeNull();
  });

  it("passes reactions to both players and ignores junk", async () => {
    const room = new ArenaRoom(fakeCtx() as never, {} as never);
    const h = await connect(room, "h", true);
    const g = await connect(room, "g");
    await room.webSocketMessage(g as never, JSON.stringify({ t: "react", r: "wow" }));
    expect(h.last("react")).toEqual({ t: "react", from: "g", r: "wow" });
    const before = h.sent.length;
    await room.webSocketMessage(g as never, "not json");
    await room.webSocketMessage(g as never, "x".repeat(5000));
    expect(h.sent.length).toBe(before);
  });

  it("settles a forfeit when a player drops out mid-game and doesn't come back", async () => {
    const ctx = fakeCtx();
    const room = new ArenaRoom(ctx as never, {} as never);
    const h = await connect(room, "h", true);
    const g = await connect(room, "g");
    await room.webSocketMessage(h as never, JSON.stringify({ t: "ready", ready: true }));
    await room.webSocketMessage(g as never, JSON.stringify({ t: "ready", ready: true }));
    vi.setSystemTime(1_003_000);
    await room.alarm();
    g.close(1006);
    await room.webSocketClose(g as never);
    expect(ctx.alarm).toBe(1_003_000 + 20_000);
    vi.setSystemTime(1_023_000);
    await room.alarm();
    const s = h.last<{ state: { phase: string; winner: string; reason: string } }>()!.state;
    expect(s).toMatchObject({ phase: "over", winner: "h", reason: "forfeit" });
  });

  it("keeps one connection per player: a new tab replaces the old one", async () => {
    const room = new ArenaRoom(fakeCtx() as never, {} as never);
    const first = await connect(room, "h", true);
    await connect(room, "h", true);
    expect(first.closed).toBe(4000);
  });
});
