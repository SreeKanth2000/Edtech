"use client";

import { useEffect, useState } from "react";
import { shuffle } from "@/lib/arena/content";
import { answer, type GameProps } from "../engine/types";
import { pairsOf, type Pair } from "./pairs";

const BOARD = 5;

/** Join each term to its definition. Clear a board and the next is dealt; 90 seconds in all. */
export default function FlashcardMatch(p: GameProps) {
  const [all] = useState(() => pairsOf(p.items, 30, p.rnd));
  useEffect(() => p.round.setup({ seconds: 90 }), [p.round]);
  const [board, setBoard] = useState(0);
  const pairs = all.slice(board * BOARD, board * BOARD + BOARD);
  const [defs, setDefs] = useState<Pair[]>(() => shuffle(pairs, p.rnd));
  const [term, setTerm] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());

  const deal = (next: number) => {
    const ps = all.slice(next * BOARD, next * BOARD + BOARD);
    if (ps.length < 2) return p.round.finish({ won: true });
    setBoard(next);
    setDefs(shuffle(ps, p.rnd));
    setDone(new Set());
    setTerm(null);
  };

  const tryMatch = async (def: Pair, el: HTMLElement) => {
    if (!term) return;
    const v = await answer(p, def, term, el, { loseLife: false });
    if (v.correct) {
      const d = new Set(done).add(def.id);
      setDone(d);
      if (d.size === pairs.length) setTimeout(() => deal(board + 1), 450);
    }
    setTerm(null);
  };

  return (
    <div key={board} className="arena-unfold grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <ul className="space-y-2" aria-label="Terms">
        {pairs.map((x) => (
          <li key={x.id}>
            <button
              type="button"
              disabled={done.has(x.id)}
              aria-pressed={term === x.term}
              onClick={() => setTerm(x.term)}
              className="arena-choice w-full rounded-2xl border-2 border-line bg-surface px-4 py-3 text-left font-display text-lg text-ink aria-pressed:border-brand aria-pressed:bg-brand/10 disabled:border-mint disabled:bg-mint/20 disabled:opacity-60"
            >
              {x.term}
            </button>
          </li>
        ))}
      </ul>
      <ul className="space-y-2" aria-label="Definitions">
        {defs.map((x) => (
          <li key={x.id}>
            <button
              type="button"
              disabled={done.has(x.id) || !term}
              onClick={(e) => tryMatch(x, e.currentTarget)}
              className="arena-choice w-full rounded-2xl border-2 border-line bg-surface px-4 py-3 text-left text-sm text-ink disabled:cursor-default data-[done]:border-mint"
              data-done={done.has(x.id) || undefined}
            >
              {x.definition}
            </button>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted sm:col-span-2">{term ? `Now pick the definition of “${term}”.` : "Pick a term, then its definition."}</p>
    </div>
  );
}
