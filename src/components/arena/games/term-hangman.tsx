"use client";

import { useEffect, useState } from "react";
import { sfx } from "../engine/sound";
import type { GameProps } from "../engine/types";
import { letters, pairsOf } from "./pairs";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const MISSES = 6;

/** Guess the term letter by letter from its definition. Six misses and the paper plane comes down. */
export default function TermHangman(p: GameProps) {
  const [list] = useState(() => pairsOf(p.items, 6, p.rnd, (t) => letters(t).length >= 4 && letters(t).length <= 18));
  const [i, setI] = useState(0);
  const [guessed, setGuessed] = useState<Set<string>>(new Set());
  const item = list[i];
  const word = item ? item.term.toUpperCase() : "";
  const misses = [...guessed].filter((g) => !word.includes(g)).length;
  const solved = item && letters(word).split("").every((c) => guessed.has(c));
  const lost = misses >= MISSES;

  const guess = (ch: string, el?: HTMLElement | null) => {
    if (!item || guessed.has(ch) || solved || lost) return;
    const g = new Set(guessed).add(ch);
    setGuessed(g);
    if (!word.includes(ch)) {
      sfx("wrong");
      const m = [...g].filter((x) => !word.includes(x)).length;
      if (m >= MISSES) {
        p.round.wrong(item, el, item.term, false);
        setTimeout(advance, 1400);
      }
      return;
    }
    sfx("tap");
    if (letters(word).split("").every((c) => g.has(c))) {
      p.round.right(item, el, 100 + (MISSES - [...g].filter((x) => !word.includes(x)).length) * 25);
      setTimeout(advance, 900);
    }
  };
  const advance = () => {
    if (i + 1 >= list.length) return p.round.finish();
    setI((n) => n + 1);
    setGuessed(new Set());
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => /^[a-z]$/i.test(e.key) && !e.metaKey && !e.ctrlKey && guess(e.key.toUpperCase());
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!item) return null;
  return (
    <div key={i} className="arena-panel arena-unfold grid gap-6 p-5 sm:grid-cols-[180px_1fr] sm:p-7">
      <Plane misses={misses} />
      <div className="space-y-5">
        <p className="text-sm font-semibold text-muted tabular-nums">
          Term {i + 1} of {list.length} · {MISSES - misses} misses left
        </p>
        <p className="text-balance font-display text-xl text-ink">{item.definition}</p>
        <p className="flex flex-wrap gap-x-3 gap-y-2 font-display text-2xl tracking-[0.2em] text-ink" aria-label="The term so far">
          {word.split(" ").map((w, n) => (
            <span key={n} className="whitespace-nowrap">
              {w.split("").map((c, k) => (
                <span key={k} className="inline-block min-w-[1ch] border-b-2 border-ink/40 text-center">
                  {!/[A-Z]/.test(c) || guessed.has(c) || lost ? c : "\u00a0"}
                </span>
              ))}
            </span>
          ))}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {ALPHABET.map((c) => (
            <button
              key={c}
              type="button"
              disabled={guessed.has(c) || solved || lost}
              onClick={(e) => guess(c, e.currentTarget)}
              data-state={!guessed.has(c) ? "" : word.includes(c) ? "right" : "wrong"}
              className="arena-choice grid size-10 place-items-center rounded-lg border-2 border-line bg-surface font-display text-ink disabled:opacity-60"
            >
              {c}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The paper plane loses height with every miss. */
function Plane({ misses }: { misses: number }) {
  const drop = (misses / MISSES) * 110;
  return (
    <svg viewBox="0 0 180 180" className="mx-auto w-40 sm:w-full" role="img" aria-label={`${misses} of ${MISSES} misses`}>
      <path d="M10 170h160" stroke="#1b2340" strokeOpacity=".2" strokeWidth="3" strokeLinecap="round" />
      <path d="M150 170v-30M140 150h20" stroke="#3dd6a3" strokeWidth="4" strokeLinecap="round" />
      <g style={{ transform: `translate(${misses * 8}px, ${drop}px) rotate(${misses * 6}deg)`, transition: "transform 500ms cubic-bezier(0.23, 1, 0.32, 1)", transformOrigin: "60px 40px" }}>
        <path d="M20 40 100 20 60 60z" fill="#fff" stroke="#2f80ff" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M60 60 66 36 100 20" fill="none" stroke="#2f80ff" strokeWidth="2" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
