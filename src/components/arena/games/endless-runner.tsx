"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { adaptTo, type Item } from "@/lib/arena/content";
import { choiceLabel, choicesFor, Prompt } from "../engine/question";
import { answer, type GameProps } from "../engine/types";
import { useRound } from "../engine/store";

/**
 * Gates race towards the runner, one per answer. Switch lanes (arrow keys, A/D, or tap a lane)
 * and you run through that gate when it arrives. Each gate comes a little faster. Three lives.
 */
export default function EndlessRunner(p: GameProps) {
  const [deck] = useState(() => adaptTo(["mcq", "tf"], p.items, p.rnd).slice(0, 40));
  const [i, setI] = useState(0);
  useEffect(() => p.round.setup({ lives: 3 }), [p.round]);
  const item = deck[i];
  if (!item) return null;
  // Each gate takes 9 s to arrive at first, down to 4 s.
  const ms = Math.max(4000, 9000 - i * 350);
  return (
    <Run
      key={item.id + i}
      p={p}
      item={item}
      ms={ms}
      n={i}
      next={() => {
        if (p.round.s.phase !== "play") return;
        if (i + 1 >= deck.length) p.round.finish({ won: true });
        else setI(i + 1);
      }}
    />
  );
}

const LETTERS = ["A", "B", "C", "D", "E", "F"];

function Run({ p, item, ms, n, next }: { p: GameProps; item: Item; ms: number; n: number; next: () => void }) {
  const [lanes] = useState(() => choicesFor(item, p.rnd));
  const [lane, setLane] = useState(Math.floor((lanes.length - 1) / 2));
  const [result, setResult] = useState<{ right: string; picked: string; correct: boolean } | null>(null);
  const laneRef = useRef(lane);
  const runner = useRef<HTMLDivElement>(null);

  const arrive = useCallback(async () => {
    const picked = lanes[laneRef.current];
    const v = await answer(p, item, picked, runner.current, { base: 100 + item.difficulty * 50 });
    setResult({ ...v, picked });
    setTimeout(next, v.correct ? 500 : 1300);
  }, [lanes, p, item, next]);

  // The gate arrives when the approach finishes, unless the round is paused or over.
  useEffect(() => {
    let left = ms;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      if (p.round.s.phase === "play") left -= now - last;
      last = now;
      if (left <= 0) return void arrive();
      if (p.round.s.phase !== "done") raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ms, arrive, p.round]);

  const move = useCallback(
    (to: number) => {
      if (result) return;
      const v = Math.max(0, Math.min(lanes.length - 1, to));
      laneRef.current = v;
      setLane(v);
    },
    [lanes.length, result],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") move(laneRef.current - 1);
      else if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") move(laneRef.current + 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move]);

  const paused = useRound(p.round, (s) => s.phase) !== "play";
  // Long answers don't fit on a gate: the gates show letters and the answers sit in a key above.
  const short = lanes.every((c) => choiceLabel(item, c).length <= 18);
  return (
    <div className="arena-panel space-y-4 p-5 sm:p-7">
      <p className="flex justify-between text-sm font-semibold text-muted tabular-nums">
        <span>Gate {n + 1}</span>
        <span>← → to switch lanes</span>
      </p>
      <Prompt item={item} />
      {!short && (
        <ol className="grid gap-1.5 sm:grid-cols-2">
          {lanes.map((c, k) => (
            <li key={c}>
              <button type="button" onClick={() => move(k)} aria-pressed={k === lane} className={`flex w-full items-start gap-2 rounded-xl px-3 py-1.5 text-left text-sm text-pretty text-ink ${k === lane ? "bg-brand/10 ring-2 ring-brand" : "bg-bg"}`}>
                <span className="font-display text-brand-strong">{LETTERS[k]}</span>
                {choiceLabel(item, c)}
              </button>
            </li>
          ))}
        </ol>
      )}
      <div className="relative h-64 overflow-hidden rounded-3xl bg-gradient-to-b from-brand/5 to-brand/15 ring-2 ring-line" style={{ perspective: 600 }}>
        <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${lanes.length}, 1fr)` }}>
          {lanes.map((c, k) => (
            <button key={c} type="button" onClick={() => move(k)} aria-pressed={k === lane} aria-label={`Lane ${k + 1}: ${choiceLabel(item, c)}`} className="relative border-x border-dashed border-line/80">
              <span
                className={`arena-gate absolute inset-x-1.5 top-0 rounded-xl border-2 bg-surface px-2 py-2 text-center font-semibold text-pretty text-ink shadow-sm ${short ? "text-sm" : "font-display text-xl"}`}
                data-state={result ? (c === result.right || choiceLabel(item, c) === result.right ? "right" : c === result.picked ? "wrong" : "dim") : undefined}
                style={{ animationDuration: `${ms}ms`, animationPlayState: paused || result ? "paused" : "running" }}
              >
                {short ? choiceLabel(item, c) : LETTERS[k]}
              </span>
            </button>
          ))}
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-3 grid" style={{ gridTemplateColumns: `repeat(${lanes.length}, 1fr)` }}>
          <div className="arena-runner flex justify-center" style={{ transform: `translateX(${lane * 100}%)` }} ref={runner}>
            <svg viewBox="0 0 32 32" className={`h-10 w-10 ${result && !result.correct ? "arena-wobble" : ""}`} aria-hidden>
              <path d="M4 18 L28 8 L18 28 L15 19 Z" fill="var(--color-brand)" stroke="var(--color-ink)" strokeWidth="1.5" strokeLinejoin="round" />
              <path d="M15 19 L28 8" stroke="var(--color-ink)" strokeWidth="1.2" />
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}
