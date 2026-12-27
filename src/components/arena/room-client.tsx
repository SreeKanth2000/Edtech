"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Item } from "@/lib/arena/content";
import type { Game } from "@/lib/arena/games";
import type { PublicState, Reaction, ServerMsg } from "@/lib/arena/room-core";
import { REACTIONS } from "@/lib/arena/room-core";
import type { Avatar } from "@/lib/arena/progress";
import { roomItemsAction, roomTicketAction, saveRound } from "@/app/arena/actions";
import { AvatarArt } from "./avatar";
import { Glyph } from "./icons";
import { PlayClient } from "./play-client";
import { sfx } from "./engine/sound";
import type { Round, RoundState } from "./engine/store";

type Saved = Extract<Awaited<ReturnType<typeof saveRound>>, { ok: true }>["result"];

export type RoomView = {
  code: string;
  me: string;
  game: Game;
  subject: string;
  level: string;
  topic: string | null;
  /** "Economics · IGCSE / O Level · Inflation" */
  context: string;
  seconds: number;
};

const REACT_ICON: Record<Reaction, { emoji: string; label: string }> = {
  clap: { emoji: "👏", label: "Applause" },
  fire: { emoji: "🔥", label: "On fire" },
  wow: { emoji: "😮", label: "Wow" },
};

const DEFAULT_AVATAR: Avatar = { body: "sky", face: "smile", hat: "none", trail: "none" };

const noop = () => () => {};
const useOrigin = () => useSyncExternalStore(noop, () => window.location.origin, () => "");

/** Ticks every 200 ms while `on`; returns the room's clock (server time). */
function useRoomClock(on: boolean, offset: number) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setNow(Date.now() + offset), 200);
    return () => clearInterval(id);
  }, [on, offset]);
  return now;
}

export function RoomClient({ view }: { view: RoomView }) {
  const { code, me } = view;
  const [room, setRoom] = useState<PublicState | null>(null);
  const [offset, setOffset] = useState(0);
  const [conn, setConn] = useState<"connecting" | "open" | "lost">("connecting");
  const [error, setError] = useState<string | null>(null);
  const [floats, setFloats] = useState<{ id: number; from: string; r: Reaction }[]>([]);
  const [pack, setPack] = useState<{ round: number; seed: string; items: Item[] } | null>(null);
  const [playing, setPlaying] = useState<number | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const waiters = useRef<((s: PublicState) => void)[]>([]);
  const roundRef = useRef<Round | null>(null);
  const unsub = useRef<(() => void) | null>(null);
  const started = useRef(-1);
  // The friend's right answers, fed to games that react to them (Tug of war pulls the rope).
  const feed = useRef(new Set<() => void>());
  const rivalSeen = useRef({ round: -1, correct: 0 });

  // The live connection: a fresh signed ticket for every (re)connect.
  useEffect(() => {
    let stop = false;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const connect = async () => {
      const res = await roomTicketAction(code);
      if (stop) return;
      if (!res.ok) {
        setError(res.error);
        setConn("lost");
        return;
      }
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(`${proto}//${window.location.host}/api/arena/room/${code}?t=${encodeURIComponent(res.ticket)}`);
      ws.current = socket;
      socket.onopen = () => {
        tries = 0;
        setConn("open");
        setError(null);
      };
      socket.onmessage = (e) => {
        let m: ServerMsg;
        try {
          m = JSON.parse(String(e.data)) as ServerMsg;
        } catch {
          return;
        }
        if (m.t === "state") {
          setOffset(m.now - Date.now());
          setRoom(m.state);
          const other = m.state.seats.find((x) => x.id !== me);
          if (other) {
            const seen = rivalSeen.current;
            if (seen.round !== m.state.round) rivalSeen.current = { round: m.state.round, correct: other.correct };
            else if (other.correct > seen.correct) {
              for (let i = seen.correct; i < other.correct; i++) for (const cb of feed.current) cb();
              seen.correct = other.correct;
            }
          }
          // The countdown ended: mount the game for this round (once per round).
          if (m.state.phase === "playing" && started.current !== m.state.round) {
            started.current = m.state.round;
            setPlaying(m.state.round);
            sfx("whoosh");
          }
          if (m.state.phase === "over") {
            for (const w of waiters.current.splice(0)) w(m.state);
          }
        } else if (m.t === "react") {
          const id = Math.random();
          setFloats((f) => [...f.slice(-6), { id, from: m.from, r: m.r }]);
          setTimeout(() => setFloats((f) => f.filter((x) => x.id !== id)), 1700);
        } else if (m.t === "error") setError(m.message);
      };
      socket.onclose = (e) => {
        if (stop) return;
        if (e.code === 4000) {
          setConn("lost");
          setError("This game is open in another tab.");
          return;
        }
        setConn("connecting");
        tries += 1;
        if (tries > 6) {
          setConn("lost");
          setError("Lost the connection to the game. Check your internet and reload.");
          return;
        }
        timer = setTimeout(connect, Math.min(8000, 500 * 2 ** tries));
      };
    };
    connect();
    return () => {
      stop = true;
      clearTimeout(timer);
      ws.current?.close(1000);
      unsub.current?.();
    };
  }, [code, me]);

  const send = useCallback((m: object) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(m));
  }, []);

  // Both players' questions for this round, from the same seed.
  const round = room?.round ?? 0;
  const packRound = pack?.round;
  useEffect(() => {
    if (!room || packRound === round) return;
    let off = false;
    roomItemsAction(code, round).then((r) => {
      if (off) return;
      if (r.ok) setPack({ round, seed: r.seed, items: r.items });
      else setError(r.error);
    });
    return () => {
      off = true;
    };
  }, [code, round, packRound, room]);

  const rivalName = room?.seats.find((x) => x.id !== me)?.tag ?? "Your friend";
  const versus = useMemo(
    () => ({
      name: rivalName,
      onRight: (cb: () => void) => {
        feed.current.add(cb);
        return () => {
          feed.current.delete(cb);
        };
      },
    }),
    [rivalName],
  );

  const phase = room?.phase;
  const clockOn = phase === "countdown" || phase === "playing";
  const now = useRoomClock(clockOn, offset);

  // A tick for each second of the countdown.
  const startsAt = room?.startsAt ?? null;
  useEffect(() => {
    if (phase === "countdown" && startsAt) {
      const left = Math.ceil((startsAt - (Date.now() + offset)) / 1000);
      if (left > 0 && left <= 3) sfx("tick");
    }
  }, [phase, startsAt, offset, now]);

  // The shared clock ran out (or the rival left): stop this player's round too.
  useEffect(() => {
    if (phase !== "over") return;
    const r = roundRef.current;
    if (r && (r.s.phase === "play" || r.s.phase === "paused")) r.finish({});
  }, [phase]);

  const onRound = useCallback(
    (r: Round) => {
      roundRef.current = r;
      unsub.current?.();
      let last = "";
      let pending: ReturnType<typeof setTimeout> | undefined;
      const push = () => {
        const s = r.s;
        const key = `${s.score}/${s.correct}/${s.total}`;
        if (key === last || s.phase === "done") return;
        last = key;
        send({ t: "progress", score: s.score, correct: s.correct, total: s.total });
      };
      const stop = r.subscribe(() => {
        clearTimeout(pending);
        pending = setTimeout(push, 250);
      });
      unsub.current = () => {
        clearTimeout(pending);
        stop();
      };
    },
    [send],
  );

  const onFinish = useCallback(
    async (s: RoundState): Promise<Saved | null> => {
      unsub.current?.();
      send({ t: "done", score: s.score, correct: s.correct, total: s.total });
      const outcome = await new Promise<PublicState>((resolve) => {
        if (room?.phase === "over" && room.round === round) resolve(room);
        else waiters.current.push(resolve);
      });
      const res = await saveRound({
        gameId: view.game.id,
        subject: view.subject,
        level: view.level,
        topic: view.topic,
        mode: "multi",
        correct: s.correct,
        total: s.total,
        score: s.score,
        durationMs: Math.round(s.playedMs),
        won: outcome.winner === me,
        topics: s.topics,
        tzOffset: -new Date().getTimezoneOffset(),
      });
      return res.ok ? res.result : null;
    },
    [send, room, round, view, me],
  );

  if (!room) {
    return (
      <section className="arena-panel mx-auto max-w-xl p-8 text-center" aria-live="polite">
        {error ? (
          <>
            <h1 className="font-display text-2xl text-ink">Couldn&apos;t open this game</h1>
            <p className="mt-2 text-muted">{error}</p>
            <Link href="/arena/multiplayer" className="arena-btn mt-5 inline-flex rounded-full bg-brand px-6 py-3 font-display text-white">
              Back to Multiplayer
            </Link>
          </>
        ) : (
          <>
            <div className="skeleton mx-auto size-16 rounded-full" />
            <p className="mt-4 text-muted">Opening the game…</p>
          </>
        )}
      </section>
    );
  }

  const mine = room.seats.find((x) => x.id === me);
  const rival = room.seats.find((x) => x.id !== me) ?? null;
  const react = (r: Reaction) => send({ t: "react", r });
  const floatsFor = (id: string) => floats.filter((f) => f.from === id);
  const banner = conn !== "open" && (
    <p className="mx-auto mb-3 max-w-xl rounded-2xl bg-accent/20 px-4 py-2 text-center text-sm text-ink" role="status">
      {conn === "connecting" ? "Reconnecting…" : error}
    </p>
  );

  const outcome = (
    <Outcome
      room={room}
      me={me}
      now={now}
      onRematch={() => send({ t: "rematch" })}
      reactions={<Reactions onReact={react} />}
      newGameHref={`/arena/multiplayer?game=${view.game.id}&subject=${view.subject}&level=${view.level}${view.topic ? `&topic=${view.topic}` : ""}`}
    />
  );

  // The game for this round stays mounted through "over", so its results show the room's outcome.
  if ((phase === "playing" || phase === "over") && playing === round && pack?.round === round) {
    return (
      <div>
        {banner}
        <PlayClient
          key={`${code}-${round}`}
          game={view.game}
          items={pack.items}
          subject={view.subject}
          level={view.level}
          topic={view.topic}
          mode="multi"
          seed={pack.seed}
          again=""
          next={null}
          back="/arena/multiplayer"
          onFinish={onFinish}
          live={{
            onRound,
            versus,
            endsAt: room.endsAt,
            offset,
            strip: <RivalStrip room={room} me={me} now={now} floats={rival ? floatsFor(rival.id) : []} onReact={react} />,
            result: outcome,
          }}
        />
      </div>
    );
  }

  if (phase === "over") {
    return (
      <div>
        {banner}
        <section className="arena-panel arena-unfold mx-auto max-w-2xl p-6 sm:p-8">
          <p className="text-center text-sm font-semibold text-muted">
            {view.game.name} · {view.context}
          </p>
          {outcome}
        </section>
      </div>
    );
  }

  if (phase === "countdown" || phase === "playing") {
    const left = phase === "countdown" && startsAt ? Math.max(1, Math.ceil((startsAt - now) / 1000)) : null;
    return (
      <div className="grid min-h-[60vh] place-items-center text-center" aria-live="assertive">
        <div>
          <p className="font-semibold text-muted">
            {view.game.name} · {mine?.tag ?? "You"} vs {rival?.tag ?? "your friend"}
          </p>
          <span key={left ?? "go"} className="arena-count mt-2 block font-display text-8xl text-brand tabular-nums">
            {left ?? "Go!"}
          </span>
          {!pack || pack.round !== round ? <p className="mt-3 text-sm text-muted">Loading the questions…</p> : null}
        </div>
      </div>
    );
  }

  // Lobby
  return (
    <div>
      {banner}
      <Lobby view={view} room={room} me={me} floats={floats} onReady={(ready) => send({ t: "ready", ready })} onReact={react} ready={Boolean(mine?.ready)} />
    </div>
  );
}

function Lobby({ view, room, me, floats, ready, onReady, onReact }: { view: RoomView; room: PublicState; me: string; floats: { id: number; from: string; r: Reaction }[]; ready: boolean; onReady: (r: boolean) => void; onReact: (r: Reaction) => void }) {
  const origin = useOrigin();
  const link = origin ? `${origin}/play-with/${view.code}` : "";
  const [copied, setCopied] = useState(false);
  const rival = room.seats.find((x) => x.id !== me);
  const seats = [room.seats.find((x) => x.id === me), rival];
  const canShare = useSyncExternalStore(noop, () => typeof navigator.share === "function", () => false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="arena-panel arena-unfold mx-auto max-w-3xl p-6 sm:p-8">
      <p className="text-center text-sm font-semibold text-muted">Play with a friend · {view.context}</p>
      <h1 className="mt-1 text-center font-display text-4xl text-ink">{view.game.name}</h1>
      <p className="mx-auto mt-2 max-w-lg text-center text-pretty text-muted">
        {view.game.how} You both get the same questions and {view.seconds} seconds on a shared clock. Higher score wins.
      </p>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {seats.map((seat, i) =>
          seat ? (
            <div key={seat.id} className="relative flex items-center gap-4 rounded-3xl border-2 border-line bg-surface p-4">
              <span className="relative grid size-20 shrink-0 place-items-center rounded-full bg-bg">
                <AvatarArt avatar={seat.avatar ?? DEFAULT_AVATAR} size={68} />
                <Floats items={floats.filter((f) => f.from === seat.id)} />
              </span>
              <div className="min-w-0">
                <p className="truncate font-display text-xl text-ink">
                  {seat.tag}
                  {seat.id === me && <span className="text-muted"> (you)</span>}
                </p>
                <p className="text-sm text-muted">{seat.host ? "Host" : "Friend"}</p>
                <p className={`mt-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-semibold ${!seat.connected ? "bg-line/60 text-muted" : seat.ready ? "bg-mint/25 text-ink" : "bg-accent/20 text-ink"}`}>
                  <span className={`size-2 rounded-full ${!seat.connected ? "bg-muted" : seat.ready ? "bg-mint" : "bg-accent"}`} aria-hidden />
                  {!seat.connected ? "Offline" : seat.ready ? "Ready" : "Not ready"}
                </p>
              </div>
            </div>
          ) : (
            <div key={`empty-${i}`} className="grid min-h-28 place-items-center rounded-3xl border-2 border-dashed border-line p-4 text-center text-muted">
              Waiting for your friend to join…
            </div>
          ),
        )}
      </div>

      {!rival && (
        <div className="mt-5 rounded-3xl bg-bg p-4">
          <label htmlFor="invite-link" className="text-sm font-semibold text-ink">
            Invite link
          </label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input id="invite-link" name="invite-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-full border-2 border-line bg-surface px-4 py-2.5 text-ink" />
            <button type="button" onClick={copy} className="arena-btn rounded-full bg-brand px-5 py-2.5 font-display text-white">
              {copied ? "Copied" : "Copy link"}
            </button>
            {canShare && (
              <button
                type="button"
                onClick={() => navigator.share({ title: `Play ${view.game.name} with me`, text: `Join my ${view.game.name} game in Brain Arena`, url: link }).catch(() => {})}
                className="arena-btn rounded-full border-2 border-line bg-surface px-5 py-2.5 font-display text-ink"
              >
                Share
              </button>
            )}
          </div>
          <p className="mt-2 text-xs text-muted">Anyone with this link can take the second seat. Friends without an account sign up first, then come straight here. The link works for 24 hours.</p>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => onReady(!ready)}
          aria-pressed={ready}
          className={`arena-btn rounded-full px-8 py-3.5 font-display text-xl ${ready ? "border-2 border-line bg-surface text-ink" : "bg-brand text-white"}`}
        >
          {ready ? "Not ready yet" : "I'm ready"}
        </button>
        <Reactions onReact={onReact} />
      </div>
      <p className="mt-3 text-center text-sm text-muted">{!rival ? "The game starts when you're both ready." : rival.ready ? `${rival.tag} is ready.` : `Waiting for ${rival.tag} to get ready.`}</p>
    </section>
  );
}

function Reactions({ onReact }: { onReact: (r: Reaction) => void }) {
  return (
    <div className="flex gap-1" role="group" aria-label="Send a reaction">
      {REACTIONS.map((r) => (
        <button key={r} type="button" onClick={() => onReact(r)} aria-label={REACT_ICON[r].label} className="arena-react-btn grid size-11 place-items-center rounded-full border-2 border-line bg-surface text-xl">
          <span aria-hidden>{REACT_ICON[r].emoji}</span>
        </button>
      ))}
    </div>
  );
}

function Floats({ items }: { items: { id: number; r: Reaction }[] }) {
  return (
    <span className="pointer-events-none absolute inset-x-0 -top-2 flex justify-center" aria-live="polite">
      {items.map((f) => (
        <span key={f.id} className="arena-react-float absolute text-3xl" role="img" aria-label={REACT_ICON[f.r].label}>
          {REACT_ICON[f.r].emoji}
        </span>
      ))}
    </span>
  );
}

function RivalStrip({ room, me, now, floats, onReact }: { room: PublicState; me: string; now: number; floats: { id: number; r: Reaction }[]; onReact: (r: Reaction) => void }) {
  const mine = room.seats.find((x) => x.id === me);
  const rival = room.seats.find((x) => x.id !== me);
  const left = room.endsAt && now ? Math.max(0, Math.ceil((room.endsAt - now) / 1000)) : null;
  const a = mine?.score ?? 0;
  const b = rival?.score ?? 0;
  const share = a + b > 0 ? a / (a + b) : 0.5;
  return (
    <div className="mb-3 rounded-3xl border-2 border-line bg-surface px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="relative grid size-11 shrink-0 place-items-center rounded-full bg-bg">
          {rival && <AvatarArt avatar={rival.avatar ?? DEFAULT_AVATAR} size={38} />}
          <Floats items={floats} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">
            {rival?.tag ?? "Your friend"} {rival && !rival.connected ? <span className="text-coral">· reconnecting…</span> : rival?.done ? <span className="text-muted">· finished</span> : null}
          </p>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-coral/30" aria-hidden>
            <div className="arena-tug-share h-full rounded-full bg-brand" style={{ transform: `scaleX(${share})` }} />
          </div>
          <p className="mt-1 flex justify-between text-xs tabular-nums text-muted">
            <span>You {a.toLocaleString("en-GB")}</span>
            <span>
              {rival?.tag ?? "Friend"} {b.toLocaleString("en-GB")}
            </span>
          </p>
        </div>
        {left != null && (
          <div className="text-right" aria-label={`${left} seconds left on the shared clock`}>
            <p className="font-display text-xl tabular-nums text-ink">{left}s</p>
            <p className="text-xs text-muted">shared clock</p>
          </div>
        )}
        <div className="hidden sm:block">
          <Reactions onReact={onReact} />
        </div>
      </div>
    </div>
  );
}

function Outcome({ room, me, now, onRematch, reactions, newGameHref }: { room: PublicState; me: string; now: number; onRematch: () => void; reactions: React.ReactNode; newGameHref: string }) {
  const mine = room.seats.find((x) => x.id === me);
  const rival = room.seats.find((x) => x.id !== me);
  const rivalName = rival?.tag ?? "Your friend";

  if (room.phase !== "over") {
    const left = room.endsAt && now ? Math.max(0, Math.ceil((room.endsAt - now) / 1000)) : null;
    return (
      <div className="mt-6 rounded-2xl bg-bg p-4 text-center" aria-live="polite">
        <p className="font-semibold text-ink">Waiting for {rivalName} to finish…</p>
        <p className="mt-1 text-sm tabular-nums text-muted">
          {rivalName} has {(rival?.score ?? 0).toLocaleString("en-GB")} points so far{left != null ? ` · ${left}s left on the clock` : ""}.
        </p>
      </div>
    );
  }

  const won = room.winner === me;
  const draw = room.winner === "draw";
  const head = draw ? "It's a draw" : won ? "You won!" : `${rivalName} won`;
  const why = room.reason === "forfeit" ? (won ? `${rivalName} left the game.` : "You left the game for too long.") : room.reason === "time" ? "Time's up on the shared clock." : "You both finished.";

  return (
    <div className="mt-6 text-center" aria-live="polite">
      <p className={`font-display text-3xl ${won ? "text-brand" : draw ? "text-ink" : "text-coral"}`}>{head}</p>
      <p className="text-sm text-muted">{why}</p>
      <div className="mx-auto mt-4 grid max-w-md grid-cols-2 gap-2">
        {[mine, rival].map((s, i) =>
          s ? (
            <div key={s.id} className={`rounded-2xl p-3 ${room.winner === s.id ? "bg-mint/20" : "bg-bg"}`}>
              <AvatarArt avatar={s.avatar ?? DEFAULT_AVATAR} size={44} className="mx-auto" />
              <p className="mt-1 truncate text-sm font-semibold text-ink">{s.id === me ? "You" : s.tag}</p>
              <p className="font-display text-2xl tabular-nums text-ink">{s.score.toLocaleString("en-GB")}</p>
              <p className="text-xs text-muted">
                {s.correct} of {s.total} right
              </p>
            </div>
          ) : (
            <div key={i} />
          ),
        )}
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        {rival &&
          (mine?.wantsRematch ? (
            <p className="rounded-full bg-bg px-5 py-3 text-sm font-semibold text-ink">Waiting for {rivalName} to say yes…</p>
          ) : (
            <button type="button" onClick={onRematch} className="arena-btn rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
              {rival.wantsRematch ? `${rivalName} wants a rematch: play again` : "Rematch"}
            </button>
          ))}
        <Link href={newGameHref} className="arena-btn rounded-full border-2 border-line bg-surface px-6 py-3 font-display text-lg text-ink">
          New game
        </Link>
        <Link href="/arena" className="arena-btn inline-flex items-center gap-1.5 rounded-full border-2 border-line bg-surface px-6 py-3 font-display text-lg text-ink">
          <Glyph name="map" size={18} /> World map
        </Link>
      </div>
      <div className="mt-4 flex justify-center">{reactions}</div>
    </div>
  );
}
