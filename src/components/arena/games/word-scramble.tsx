"use client";

import { useEffect, useState } from "react";
import { shuffle } from "@/lib/arena/content";
import { sfx } from "../engine/sound";
import { answer, type GameProps } from "../engine/types";
import { letters, pairsOf } from "./pairs";

type Tile = { id: number; ch: string };

/** Unscramble the term from its definition. A hint reveals the first letter for half the points. */
export default function WordScramble(p: GameProps) {
  const [list] = useState(() => pairsOf(p.items, 8, p.rnd, (t) => letters(t).length >= 4 && letters(t).length <= 14));
  useEffect(() => p.round.setup({ seconds: 120 }), [p.round]);
  const [i, setI] = useState(0);
  const item = list[i];
  const word = item ? letters(item.term) : "";
  const [tiles, setTiles] = useState<Tile[]>(() => scramble(word, p.rnd));
  const [built, setBuilt] = useState<Tile[]>([]);
  const [hinted, setHinted] = useState(false);
  if (!item) return null;

  const next = () => {
    if (i + 1 >= list.length) return p.round.finish();
    const w = letters(list[i + 1].term);
    setI(i + 1);
    setTiles(scramble(w, p.rnd));
    setBuilt([]);
    setHinted(false);
  };

  const place = async (t: Tile, el: HTMLElement) => {
    sfx("tap");
    const b = [...built, t];
    setBuilt(b);
    if (b.length < word.length) return;
    const guess = b.map((x) => x.ch).join("");
    // The judge compares the typed term ignoring spaces and case.
    const v = await answer(p, item, guess === word ? item.term : guess, el, { loseLife: false, base: hinted ? 60 : 120 });
    setTimeout(v.correct ? next : () => setBuilt([]), v.correct ? 450 : 500);
  };

  return (
    <div key={i} className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
      <p className="text-sm font-semibold text-muted tabular-nums">
        Term {i + 1} of {list.length} · {word.length} letters
      </p>
      <p className="text-balance font-display text-xl text-ink">{item.definition}</p>
      <div className="flex min-h-14 flex-wrap gap-1.5" aria-label="Your answer so far" aria-live="polite">
        {Array.from({ length: word.length }, (_, n) => (
          <span key={n} className={`grid size-11 place-items-center rounded-xl border-2 font-display text-xl ${built[n] ? "border-brand bg-brand/10 text-ink" : hinted && n === 0 ? "border-accent text-muted" : "border-dashed border-line text-transparent"}`}>
            {built[n]?.ch ?? (hinted && n === 0 ? word[0] : "·")}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {tiles.map((t) => {
          const used = built.some((b) => b.id === t.id);
          return (
            <button key={t.id} type="button" disabled={used} onClick={(e) => place(t, e.currentTarget)} className="arena-choice grid size-12 place-items-center rounded-xl border-2 border-line bg-surface font-display text-xl text-ink disabled:opacity-25">
              {t.ch}
            </button>
          );
        })}
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => setBuilt(built.slice(0, -1))} disabled={!built.length} className="arena-btn rounded-full border-2 border-line px-4 py-1.5 text-sm font-semibold text-ink">
          Undo
        </button>
        <button type="button" onClick={() => setHinted(true)} disabled={hinted} className="arena-btn rounded-full border-2 border-line px-4 py-1.5 text-sm font-semibold text-ink">
          Hint: first letter
        </button>
        <button
          type="button"
          onClick={() => {
            p.round.wrong(item, null, item.term, false);
            next();
          }}
          className="arena-btn ml-auto rounded-full px-4 py-1.5 text-sm font-semibold text-muted"
        >
          Skip
        </button>
      </div>
    </div>
  );
}

function scramble(word: string, rnd: () => number): Tile[] {
  const tiles = word.split("").map((ch, id) => ({ id, ch }));
  let s = shuffle(tiles, rnd);
  for (let n = 0; n < 5 && s.map((t) => t.ch).join("") === word; n++) s = shuffle(tiles, rnd);
  return s;
}
