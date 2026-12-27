"use client";

import { useEffect, useRef, useState } from "react";
import { shuffle } from "@/lib/arena/content";
import { sfx } from "../engine/sound";
import { answer, type GameProps } from "../engine/types";
import { pairsOf, type Pair } from "./pairs";

const CALL_MS = 12_000;

/** Lines on a size×size card: rows, columns and both diagonals. */
function lines(size: number) {
  const L: number[][] = [];
  for (let r = 0; r < size; r++) L.push(Array.from({ length: size }, (_, c) => r * size + c));
  for (let c = 0; c < size; c++) L.push(Array.from({ length: size }, (_, r) => r * size + c));
  L.push(Array.from({ length: size }, (_, k) => k * size + k));
  L.push(Array.from({ length: size }, (_, k) => k * size + (size - 1 - k)));
  return L;
}

/** Definitions are called one by one; mark the matching term. A full line wins. */
export default function DefinitionBingo(p: GameProps) {
  const [{ card, size, calls }] = useState(() => {
    const ps = pairsOf(p.items, 25, p.rnd);
    const size = ps.length >= 25 ? 5 : ps.length >= 16 ? 4 : 3;
    const card = ps.slice(0, size * size);
    return { card, size, calls: shuffle(card, p.rnd) };
  });
  const [n, setN] = useState(0);
  const [marked, setMarked] = useState<Set<number>>(new Set());
  const [left, setLeft] = useState(CALL_MS);
  const called = calls[n];
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const nextCall = () => {
    setLeft(CALL_MS);
    if (n + 1 >= calls.length) return p.round.finish({ won: false });
    setN(n + 1);
    sfx("whoosh");
  };

  const onTimeout = useRef<() => void>(() => {});
  useEffect(() => {
    onTimeout.current = () => {
      if (!called) return;
      p.round.wrong(called, null, called.term, false);
      nextCall();
    };
  });
  useEffect(() => {
    timer.current = setInterval(() => {
      if (p.round.s.phase !== "play") return;
      setLeft((l) => {
        if (l - 200 > 0) return l - 200;
        setTimeout(() => onTimeout.current(), 0);
        return CALL_MS;
      });
    }, 200);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [p.round]);

  const mark = async (i: number, x: Pair, el: HTMLElement) => {
    if (!called || marked.has(i)) return;
    const v = await answer(p, called, x.term, el, { loseLife: false, base: 100 });
    if (!v.correct) return;
    const m = new Set(marked).add(i);
    setMarked(m);
    if (lines(size).some((l) => l.every((k) => m.has(k)))) {
      p.round.bonus(500);
      return setTimeout(() => p.round.finish({ won: true }), 600);
    }
    nextCall();
  };

  if (!called) return null;
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_auto]">
      <div className="arena-panel space-y-3 p-5" aria-live="polite">
        <p className="text-sm font-semibold text-muted tabular-nums">
          Call {n + 1} of {calls.length}
        </p>
        <p key={n} className="arena-unfold text-balance font-display text-xl text-ink">
          {called.definition}
        </p>
        <div className="h-1.5 overflow-hidden rounded-full bg-bg" aria-hidden="true">
          <div className="h-full origin-left rounded-full bg-accent transition-transform duration-200 ease-linear" style={{ transform: `scaleX(${Math.max(0, left / CALL_MS)})` }} />
        </div>
        <button type="button" onClick={() => (p.round.wrong(called, null, called.term, false), nextCall())} className="text-sm font-semibold text-muted">
          Skip this call
        </button>
      </div>
      <div className="arena-panel grid gap-1.5 p-3" style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}>
        {card.map((x, i) => (
          <button
            key={x.id}
            type="button"
            onClick={(e) => mark(i, x, e.currentTarget)}
            disabled={marked.has(i)}
            className={`arena-choice grid aspect-square w-full min-w-16 place-items-center rounded-xl border-2 p-1 text-center text-xs leading-tight font-semibold sm:min-w-20 sm:text-sm ${marked.has(i) ? "border-mint bg-mint/30 text-ink" : "border-line bg-surface text-ink"}`}
          >
            {x.term}
          </button>
        ))}
      </div>
    </div>
  );
}
