/**
 * One live "play with a friend" room. The Worker checks the player's signed ticket, then hands the
 * WebSocket here. The rules live in src/lib/arena/room-core.ts; this class only stores the state,
 * keeps the sockets (hibernating between messages, so idle rooms cost nothing) and sets alarms for
 * the countdown, the shared clock and forfeits.
 */
import { DurableObject } from "cloudflare:workers";
import { join, leave, message, newRoom, tick, type ClientMsg, type RoomState, type ServerMsg, type Step } from "../src/lib/arena/room-core";
import type { Ticket } from "../src/lib/arena/ticket";

type Attachment = { pid: string };

export class ArenaRoom extends DurableObject {
  private async load(): Promise<RoomState | null> {
    return (await this.ctx.storage.get<RoomState>("state")) ?? null;
  }

  private async apply(step: Step, from?: WebSocket) {
    await this.ctx.storage.put("state", step.state);
    if (step.alarm !== undefined) {
      if (step.alarm == null) await this.ctx.storage.deleteAlarm();
      else await this.ctx.storage.setAlarm(step.alarm);
    }
    for (const m of step.broadcast) this.send(m);
    if (step.reply && from) this.sendTo(from, step.reply);
  }

  private send(m: ServerMsg) {
    const text = JSON.stringify(m);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(text);
      } catch {
        // A socket that is closing; its close handler tidies up.
      }
    }
  }

  private sendTo(ws: WebSocket, m: ServerMsg) {
    try {
      ws.send(JSON.stringify(m));
    } catch {
      // ignore
    }
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    const seat = JSON.parse(request.headers.get("x-ha-seat") ?? "null") as Ticket | null;
    if (!seat) return new Response("Forbidden", { status: 403 });

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    // One connection per player: a newer tab replaces an older one.
    for (const ws of this.ctx.getWebSockets()) {
      if ((ws.deserializeAttachment() as Attachment | null)?.pid === seat.pid) ws.close(4000, "Opened in another tab");
    }
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ pid: seat.pid } satisfies Attachment);

    const state = (await this.load()) ?? newRoom(seat.code, seat.gameId, seat.seconds);
    await this.apply(join(state, { id: seat.pid, tag: seat.tag, avatar: seat.avatar, host: seat.host }, Date.now()), server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const pid = (ws.deserializeAttachment() as Attachment | null)?.pid;
    const state = await this.load();
    if (!pid || !state || typeof raw !== "string" || raw.length > 2000) return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw) as ClientMsg;
    } catch {
      return;
    }
    await this.apply(message(state, pid, msg, Date.now()), ws);
  }

  async webSocketClose(ws: WebSocket) {
    await this.dropped(ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.dropped(ws);
  }

  private async dropped(ws: WebSocket) {
    const pid = (ws.deserializeAttachment() as Attachment | null)?.pid;
    const state = await this.load();
    if (!pid || !state) return;
    // Still connected from another tab: not a drop.
    const others = this.ctx.getWebSockets().filter((s) => s !== ws && (s.deserializeAttachment() as Attachment | null)?.pid === pid);
    if (others.length) return;
    await this.apply(leave(state, pid, Date.now()));
  }

  async alarm() {
    const state = await this.load();
    if (state) await this.apply(tick(state, Date.now()));
  }
}
