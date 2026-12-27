"use client";

import { useEffect, useState } from "react";
import { shuffle } from "@/lib/arena/content";
import type { GameProps } from "../engine/types";
import { Feedback, Meter } from "./kit";

/**
 * A turn-based simulation: each turn an event happens and the player picks a response. The best
 * response scores; every response moves the meters. Meters that end in the good half add a bonus.
 */
export type SimMeter = { key: string; label: string; start: number; min: number; max: number; good: "high" | "low"; show?: (v: number) => string };
export type SimChoice = { text: string; effect: Record<string, number>; best?: boolean; why: string };
export type SimEvent = { title: string; text: string; choices: SimChoice[] };

export function Sim({ p, meters, events, turns, turnLabel, seconds = 0, fail }: { p: GameProps; meters: SimMeter[]; events: SimEvent[]; turns: number; turnLabel: string; seconds?: number; fail?: (m: Record<string, number>) => string | null }) {
  const [deck] = useState(() => shuffle(events, p.rnd).slice(0, turns).map((e) => ({ ...e, choices: shuffle(e.choices, p.rnd) })));
  const [vals, setVals] = useState<Record<string, number>>(() => Object.fromEntries(meters.map((m) => [m.key, m.start])));
  const [t, setT] = useState(0);
  const [picked, setPicked] = useState<SimChoice | null>(null);
  useEffect(() => p.round.setup(seconds ? { seconds } : {}), [p.round, seconds]);
  const ev = deck[t];

  const choose = (c: SimChoice, el: HTMLElement) => {
    if (picked) return;
    setPicked(c);
    setVals((v) => {
      const n = { ...v };
      for (const m of meters) n[m.key] = Math.max(m.min, Math.min(m.max, n[m.key] + (c.effect[m.key] ?? 0)));
      return n;
    });
    if (c.best) p.round.right(null, el, 200);
    else p.round.wrong(null, el, deck[t].choices.find((x) => x.best)?.text, false);
  };
  const next = () => {
    setPicked(null);
    if (p.round.s.phase !== "play") return;
    const broke = fail?.(vals);
    if (broke || t + 1 >= deck.length) {
      let good = 0;
      for (const m of meters) {
        const f = (vals[m.key] - m.min) / (m.max - m.min || 1);
        if (m.good === "high" ? f >= 0.5 : f <= 0.5) good++;
      }
      p.round.bonus(good * 100);
      p.round.finish({ won: !broke && good >= Math.ceil(meters.length / 2) });
    } else setT(t + 1);
  };
  if (!ev) return null;
  const broke = picked ? fail?.(vals) : null;

  return (
    <div className="space-y-4">
      <div className="arena-panel grid gap-3 p-5 sm:grid-cols-2" aria-label="Your numbers">
        {meters.map((m) => (
          <Meter key={m.key} label={m.label} value={vals[m.key]} min={m.min} max={m.max} good={m.good} show={m.show} />
        ))}
      </div>
      <div key={t} className="arena-panel arena-unfold space-y-4 p-5 sm:p-7">
        <p className="flex justify-between text-sm font-semibold text-muted tabular-nums">
          <span>
            {turnLabel} {t + 1} of {deck.length}
          </span>
          <span>{ev.title}</span>
        </p>
        <p className="text-balance font-display text-xl leading-snug text-ink">{ev.text}</p>
        <div className="grid gap-2">
          {ev.choices.map((c) => (
            <button key={c.text} type="button" disabled={Boolean(picked)} onClick={(e) => choose(c, e.currentTarget)} data-state={picked ? (c.best ? "right" : c === picked ? "wrong" : "dim") : undefined} className="arena-choice rounded-2xl border-2 border-line bg-surface px-4 py-3 text-left font-semibold text-pretty text-ink">
              {c.text}
            </button>
          ))}
        </div>
        {picked && (
          <div className="space-y-3">
            <Feedback good={Boolean(picked.best)} text={picked.best ? picked.why : `${picked.why} Best here: ${ev.choices.find((x) => x.best)?.text}.`} />
            {broke && <Feedback good={false} text={broke} />}
            <button type="button" autoFocus onClick={next} className="arena-btn w-full rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
              {broke || t + 1 >= deck.length ? "See how you did" : `Next ${turnLabel.toLowerCase()}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
