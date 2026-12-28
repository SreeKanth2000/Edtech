"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import { seeded, type Item } from "@/lib/arena/content";
import { judge } from "@/lib/arena/judge";
import type { Game } from "@/lib/arena/games";
import { topicTitle } from "@/lib/arena/topics";
import { BADGES } from "@/lib/arena/progress";
import { saveRound } from "@/app/arena/actions";
import { Glyph } from "../icons";
import { confetti, flyTo } from "./fx";
import { resumeSound, sfx, setSound, soundOn, subscribeSound } from "./sound";
import { multiplier, Round, useRound, type RoundState } from "./store";
import type { GameProps, Verdict, Versus } from "./types";

type Saved = Extract<Awaited<ReturnType<typeof saveRound>>, { ok: true }>["result"];

export type HostProps = {
  game: Game;
  Component: ComponentType<GameProps>;
  items: Item[];
  subject: string;
  level: string;
  topic: string | null;
  mode: "solo" | "multi" | "daily" | "boss";
  seed: string;
  /** Where "Next game" goes. */
  next: { href: string; name: string } | null;
  /** Where "Play again" goes (a fresh seed). */
  again: string;
  back: string;
  /** Mission play replaces checking and saving; free play leaves these out. */
  check?: (item: Item, answer: string) => Promise<Verdict>;
  onFinish?: (s: RoundState) => Promise<Saved | null>;
  /** A teacher's mission: no right answers shown, the mark goes to Assignments. */
  mission?: { title: string; course: string; attemptsLeft: number };
  /**
   * A live game with a friend: the room has already counted down, so play starts at once; there
   * is no pausing (the shared clock keeps running); the rival's strip sits above the game and the
   * room's result replaces the usual buttons.
   */
  live?: { onRound?: (round: Round) => void; strip: ReactNode; result: ReactNode; versus?: Versus; endsAt?: number | null; offset?: number };
};

export function GameHost(p: HostProps) {
  const round = useMemo(() => new Round(), []);
  const rnd = useMemo(() => seeded(p.seed), [p.seed]);
  const phase = useRound(round, (s) => s.phase);
  const [count, setCount] = useState<number | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const latest = useRef(p);
  useEffect(() => {
    latest.current = p;
  });
  const check = useCallback(async (item: Item, a: string) => (latest.current.check ? latest.current.check(item, a) : judge(item, a)), []);

  useEffect(() => {
    round.whenDone(async (s) => {
      const p = latest.current;
      try {
        if (p.onFinish) return setSaved(await p.onFinish(s));
        const res = await saveRound({
          gameId: p.game.id,
          subject: p.subject,
          level: p.level,
          topic: p.topic,
          mode: p.mode,
          correct: s.correct,
          total: s.total,
          score: s.score,
          durationMs: Math.round(s.playedMs),
          won: s.won ?? undefined,
          topics: s.topics,
          tzOffset: -new Date().getTimezoneOffset(),
        });
        if (res.ok) setSaved(res.result);
        else setSaveError(res.error);
      } catch {
        setSaveError("Couldn't save this round. Check your connection.");
      }
    });
    return () => round.dispose();
  }, [round]);

  // Pause when the tab is hidden, and on Escape.
  useEffect(() => {
    const onVis = () => document.hidden && !latest.current.live && round.pause();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || latest.current.live) return;
      if (round.s.phase === "play") round.pause();
      else if (round.s.phase === "paused") round.resume();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("keydown", onKey);
    };
  }, [round]);

  useEffect(() => {
    if (!latest.current.live) return;
    const live = latest.current.live;
    live.onRound?.(round);
    resumeSound();
    round.start();
    if (live.endsAt) round.matchClock(live.endsAt - (Date.now() + (live.offset ?? 0)));
  }, [round]);

  const begin = () => {
    resumeSound();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return round.start();
    setCount(3);
    sfx("tick");
    let n = 3;
    const id = setInterval(() => {
      n -= 1;
      if (n === 0) {
        clearInterval(id);
        setCount(null);
        sfx("whoosh");
        round.start();
      } else {
        setCount(n);
        sfx("tick");
      }
    }, 650);
  };

  const Component = p.Component;
  const gp: GameProps = { game: p.game, items: p.items, round, rnd, check, subject: p.subject, level: p.level, versus: p.live?.versus };

  return (
    <div className="relative mx-auto w-full max-w-4xl">
      {phase === "intro" && count == null && !p.live && <Intro {...p} onStart={begin} />}
      {count != null && (
        <div className="grid min-h-[60vh] place-items-center" aria-live="assertive">
          <span key={count} className="arena-count font-display text-8xl text-brand tabular-nums">
            {count}
          </span>
        </div>
      )}
      {phase !== "intro" && phase !== "done" && (
        <>
          {p.live?.strip}
          <PlayHud round={round} canPause={!p.live} />
          <div className="relative mt-4">
            <Component {...gp} />
            {phase === "paused" && <Paused round={round} back={p.back} />}
          </div>
        </>
      )}
      {phase === "done" && <Results round={round} host={p} saved={saved} error={saveError} />}
    </div>
  );
}

function Intro(p: HostProps & { onStart: () => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => btn.current?.focus(), []);
  const enough = p.items.length >= Math.max(1, p.game.minItems) || p.game.generated;
  return (
    <section className="arena-panel mx-auto max-w-xl p-6 text-center sm:p-8">
      <p className="text-sm font-semibold text-muted">
        {p.mission ? `Mission · ${p.mission.course}` : p.topic ? topicTitle(p.topic) : "Mixed topics"} · {p.mode === "daily" ? "Daily challenge" : p.mode === "boss" ? "Boss level" : p.game.length === "quick" ? "Quick game" : "Long game"}
      </p>
      <h1 className="mt-1 font-display text-4xl text-ink">{p.game.name}</h1>
      <p className="mx-auto mt-3 max-w-md text-pretty text-muted">{p.game.how}</p>
      {p.mission && (
        <p className="mx-auto mt-3 max-w-md rounded-2xl bg-accent/15 px-4 py-2.5 text-pretty text-sm text-ink">
          <strong>{p.mission.title}</strong>: your teacher&apos;s mission. Your first answer to each question counts, and your mark goes to Assignments.
          {p.mission.attemptsLeft > 1 ? ` You have ${p.mission.attemptsLeft} attempts; the best one counts.` : " You get one attempt."}
        </p>
      )}
      {enough ? (
        <button ref={btn} type="button" onClick={p.onStart} className="arena-btn mt-6 inline-flex items-center gap-2 rounded-full bg-brand px-8 py-3.5 font-display text-xl text-white">
          <Glyph name="play" size={20} /> Start
        </button>
      ) : (
        <p className="mt-6 rounded-2xl bg-bg p-4 text-sm text-muted">
          There aren&apos;t enough questions for this game on {p.topic ? topicTitle(p.topic) : "this subject"} yet. Try another topic or game.
        </p>
      )}
      <p className="mt-4 text-xs text-muted">Esc pauses · number keys pick answers</p>
    </section>
  );
}

function SoundToggle() {
  const on = useSyncExternalStore(subscribeSound, soundOn, () => false);
  return (
    <button type="button" onClick={() => setSound(!on)} aria-pressed={on} aria-label={on ? "Turn sound off" : "Turn sound on"} className="arena-icon-btn">
      <Glyph name={on ? "sound" : "mute"} />
    </button>
  );
}

/** The in-game HUD: clock, score, lives, combo, pause and sound. */
function PlayHud({ round, canPause = true }: { round: Round; canPause?: boolean }) {
  const s = useRound(round, (x) => x);
  const mult = multiplier(s.combo);
  const secs = s.left != null ? Math.ceil(s.left / 1000) : null;
  return (
    <div className="arena-panel flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5">
      {secs != null && (
        <div className="flex min-w-24 items-center gap-2" data-low={secs <= 5 || undefined}>
          <Glyph name="clock" className="text-muted" />
          <div className="h-2 w-16 overflow-hidden rounded-full bg-bg" aria-hidden="true">
            <div className="h-full origin-left rounded-full bg-brand transition-transform duration-100 ease-linear in-data-low:bg-coral" style={{ transform: `scaleX(${s.limit ? s.left! / s.limit : 0})` }} />
          </div>
          <span className="font-display text-lg tabular-nums text-ink in-data-low:text-coral" aria-label={`${secs} seconds left`}>
            {secs}
          </span>
        </div>
      )}
      <div className="font-display text-lg tabular-nums text-ink" aria-label={`Score ${s.score}`}>
        {s.score.toLocaleString("en-GB")}
      </div>
      {s.maxLives != null && (
        <div className="flex gap-0.5" aria-label={`${s.lives} lives left`}>
          {Array.from({ length: s.maxLives }, (_, i) => (
            <Glyph key={i} name="heart" size={18} className={i < (s.lives ?? 0) ? "fill-coral text-coral" : "text-line"} />
          ))}
        </div>
      )}
      <div className="flex items-center gap-1.5" aria-label={`Combo ${s.combo}, times ${mult}`}>
        <Glyph name="bolt" size={18} className={mult > 1 ? "fill-accent text-ink" : "text-muted"} />
        <span key={mult} className={`font-display tabular-nums ${mult > 1 ? "arena-pop text-ink" : "text-muted"}`}>
          ×{mult}
        </span>
        <span className="text-xs tabular-nums text-muted">{s.combo > 0 ? `${s.combo} in a row` : ""}</span>
      </div>
      <div className="ml-auto flex gap-1">
        <SoundToggle />
        {canPause && (
          <button type="button" onClick={() => (s.phase === "paused" ? round.resume() : round.pause())} aria-label={s.phase === "paused" ? "Resume" : "Pause"} className="arena-icon-btn">
            <Glyph name={s.phase === "paused" ? "play" : "pause"} />
          </button>
        )}
      </div>
    </div>
  );
}

function Paused({ round, back }: { round: Round; back: string }) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => btn.current?.focus(), []);
  return (
    <div className="absolute inset-0 z-10 grid place-items-center rounded-3xl bg-bg/85 backdrop-blur-sm" role="dialog" aria-label="Paused">
      <div className="text-center">
        <p className="font-display text-3xl text-ink">Paused</p>
        <div className="mt-4 flex justify-center gap-2">
          <button ref={btn} type="button" onClick={() => round.resume()} className="arena-btn rounded-full bg-brand px-6 py-2.5 font-display text-white">
            Resume
          </button>
          <Link href={back} className="arena-btn rounded-full border-2 border-line bg-surface px-6 py-2.5 font-display text-ink">
            Quit
          </Link>
        </div>
      </div>
    </div>
  );
}

function CountUp({ to, ms = 900 }: { to: number; ms?: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const dur = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms;
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = dur ? Math.min(1, (t - t0) / dur) : 1;
      setV(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return <>{v.toLocaleString("en-GB")}</>;
}

function Results({ round, host, saved, error }: { round: Round; host: HostProps; saved: Saved | null; error: string | null }) {
  const s = round.s;
  const router = useRouter();
  const xpRef = useRef<HTMLDivElement>(null);
  const coinRef = useRef<HTMLDivElement>(null);
  const flown = useRef(false);
  const accuracy = s.total ? Math.round((s.correct / s.total) * 100) : 0;

  useEffect(() => {
    if (!saved || flown.current) return;
    flown.current = true;
    // XP and coins fly into the HUD meters, which tick up as they land.
    const t = setTimeout(() => {
      flyTo(xpRef.current, '[data-hud="xp"]', Math.min(12, Math.max(3, Math.round(saved.xp / 10))), "xp");
      if (saved.coins) flyTo(coinRef.current, '[data-hud="coins"]', Math.min(10, saved.coins), "coin");
      setTimeout(() => window.dispatchEvent(new CustomEvent("arena:hud", { detail: saved.totals })), 650);
      if (saved.newBest || saved.badges.length || saved.levelUp) {
        confetti(saved.levelUp ? 110 : 70);
        sfx(saved.levelUp ? "level" : "coin");
      }
    }, 700);
    return () => clearTimeout(t);
  }, [saved]);

  const headline = host.live ? "Your round" : s.won === false ? "Out of lives" : s.won ? "You won" : accuracy === 100 && s.total > 0 ? "Flawless" : accuracy >= 70 ? "Great round" : "Round complete";

  return (
    <section className="arena-panel arena-unfold mx-auto max-w-2xl p-6 sm:p-8" aria-live="polite">
      <p className="text-center text-sm font-semibold text-muted">{host.game.name}</p>
      <h1 className="text-center font-display text-4xl text-ink">{headline}</h1>
      <p className="mt-4 text-center font-display text-6xl tabular-nums text-brand">
        <CountUp to={s.score} />
      </p>
      <p className="text-center text-sm text-muted">points</p>

      <dl className="mt-6 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <Stat label="Accuracy" value={`${accuracy}%`} />
        <Stat label="Right answers" value={`${s.correct} of ${s.total}`} />
        <div ref={xpRef}>
          <Stat label="XP earned" value={saved ? `+${saved.xp}` : "…"} />
        </div>
        <div ref={coinRef}>
          <Stat label="Coins earned" value={saved ? `+${saved.coins}` : "…"} />
        </div>
      </dl>

      {saved && (saved.newBest || saved.levelUp || saved.badges.length > 0) && (
        <ul className="mt-5 flex flex-wrap justify-center gap-2">
          {saved.levelUp && <Pill glyph="stars" text={`Level ${saved.totals.level}!`} />}
          {saved.newBest && <Pill glyph="trophy" text="New personal best" />}
          {saved.badges.map((b) => {
            const badge = BADGES.find((x) => x.id === b);
            return badge ? <Pill key={b} glyph={badge.icon} text={`Badge: ${badge.name}`} /> : null;
          })}
        </ul>
      )}
      {error && <p className="mt-4 rounded-xl bg-coral/10 p-3 text-center text-sm text-ink">{error}</p>}

      {host.mission && (
        <p className="mt-5 rounded-2xl bg-mint/15 p-3 text-center text-sm text-ink">
          Saved to Assignments{saved && "marks" in saved ? ` (${(saved as { marks: { score: number; max: number } }).marks.score} of ${(saved as { marks: { score: number; max: number } }).marks.max} marks)` : ""}. Your teacher checks it; your corrected sheet comes when the mission closes or your teacher releases it.
        </p>
      )}

      {s.missed.length > 0 && !host.mission && (
        <details className="mt-6 rounded-2xl bg-bg p-4" open={s.missed.length <= 3}>
          <summary className="cursor-pointer font-semibold text-ink">Right answers to the ones you missed ({s.missed.length})</summary>
          <ul className="mt-3 space-y-3">
            {s.missed.slice(0, 12).map(({ item, right }) => (
              <li key={item.id} className="text-sm">
                <p className="text-muted">{promptOf(item)}</p>
                <p className="font-semibold text-ink">{right}</p>
                {item.explain && <p className="text-muted">{item.explain}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {host.live ? (
        host.live.result
      ) : (
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => router.push(host.again)} className="arena-btn rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
          {host.mission ? (host.mission.attemptsLeft > 1 ? "Try again" : "Back to missions") : "Play again"}
        </button>
        {host.game.multiplayer && !host.mission && (
          <Link href={`/arena/multiplayer?game=${host.game.id}&subject=${host.subject}&level=${host.level}${host.topic ? `&topic=${host.topic}` : ""}`} className="arena-btn rounded-full border-2 border-line bg-surface px-6 py-3 font-display text-lg text-ink">
            Challenge a friend
          </Link>
        )}
        {host.next && (
          <Link href={host.next.href} className="arena-btn rounded-full border-2 border-line bg-surface px-6 py-3 font-display text-lg text-ink">
            Next: {host.next.name}
          </Link>
        )}
      </div>
      )}
    </section>
  );
}

function promptOf(i: Item) {
  switch (i.type) {
    case "pair":
      return i.definition;
    case "sort":
    case "order":
      return i.prompt;
    case "scenario":
      return i.title;
    case "ledger":
      return i.transaction;
    case "diagram":
      return `${i.market}: ${i.event}`;
    case "gap":
      return i.text.replace("___", "…");
    case "tf":
      return i.statement;
    default:
      return i.q;
  }
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-bg px-3 py-3">
      <dd className="font-display text-2xl tabular-nums text-ink">{value}</dd>
      <dt className="text-xs text-muted">{label}</dt>
    </div>
  );
}

function Pill({ glyph, text }: { glyph: string; text: string }) {
  return (
    <li className="arena-pop flex items-center gap-1.5 rounded-full bg-accent/30 px-3 py-1.5 text-sm font-semibold text-ink">
      <Glyph name={glyph} size={16} /> {text}
    </li>
  );
}
