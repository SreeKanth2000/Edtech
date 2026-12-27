"use client";

import { useMemo, useRef, useState } from "react";
import { answer, type GameProps } from "../engine/types";
import { gridWord, letters, pairsOf, type Pair } from "./pairs";

type Entry = { pair: Pair; word: string; r: number; c: number; across: boolean; n: number };

/** Lays words on a grid so each new word crosses one already placed. */
function layout(pairs: Pair[]): Entry[] {
  const cells = new Map<string, string>();
  const placed: Entry[] = [];
  const key = (r: number, c: number) => `${r},${c}`;
  const fits = (w: string, r: number, c: number, across: boolean) => {
    let crosses = 0;
    for (let k = 0; k < w.length; k++) {
      const rr = across ? r : r + k;
      const cc = across ? c + k : c;
      const have = cells.get(key(rr, cc));
      if (have && have !== w[k]) return -1;
      if (have) crosses++;
      else {
        // No side-by-side neighbours for new letters.
        const n1 = across ? cells.get(key(rr - 1, cc)) : cells.get(key(rr, cc - 1));
        const n2 = across ? cells.get(key(rr + 1, cc)) : cells.get(key(rr, cc + 1));
        if (n1 || n2) return -1;
      }
    }
    const before = across ? cells.get(key(r, c - 1)) : cells.get(key(r - 1, c));
    const after = across ? cells.get(key(r, c + w.length)) : cells.get(key(r + w.length, c));
    if (before || after) return -1;
    return crosses;
  };
  for (const pair of pairs.sort((a, b) => letters(b.term).length - letters(a.term).length)) {
    const w = letters(pair.term);
    if (!placed.length) {
      placed.push({ pair, word: w, r: 0, c: 0, across: true, n: 0 });
      [...w].forEach((ch, k) => cells.set(key(0, k), ch));
      continue;
    }
    let done = false;
    for (const e of placed) {
      for (let i = 0; i < e.word.length && !done; i++)
        for (let j = 0; j < w.length && !done; j++) {
          if (e.word[i] !== w[j]) continue;
          const across = !e.across;
          const r = e.across ? e.r - j : e.r + i;
          const c = e.across ? e.c + i : e.c - j;
          if (fits(w, r, c, across) > 0) {
            placed.push({ pair, word: w, r, c, across, n: 0 });
            [...w].forEach((ch, k) => cells.set(key(across ? r : r + k, across ? c + k : c), ch));
            done = true;
          }
        }
      if (done) break;
    }
    if (placed.length >= 8) break;
  }
  const minR = Math.min(...placed.map((e) => e.r));
  const minC = Math.min(...placed.map((e) => e.c));
  placed.forEach((e) => {
    e.r -= minR;
    e.c -= minC;
  });
  // Number the starts reading order, like a printed crossword.
  const starts = [...new Set(placed.map((e) => `${e.r},${e.c}`))].sort((a, b) => {
    const [ar, ac] = a.split(",").map(Number);
    const [br, bc] = b.split(",").map(Number);
    return ar - br || ac - bc;
  });
  placed.forEach((e) => (e.n = starts.indexOf(`${e.r},${e.c}`) + 1));
  return placed;
}

/** A fresh crossword from the topic's terms. Pick a clue, type the term; solved words fill the grid. */
export default function Crossword(p: GameProps) {
  const entries = useMemo(() => layout(pairsOf(p.items, 14, p.rnd, gridWord)), [p.items, p.rnd]);
  const [solved, setSolved] = useState<Set<string>>(new Set());
  const [active, setActive] = useState(0);
  const [typed, setTyped] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const rows = Math.max(...entries.map((e) => (e.across ? e.r + 1 : e.r + e.word.length)));
  const cols = Math.max(...entries.map((e) => (e.across ? e.c + e.word.length : e.c + 1)));
  const cell = new Map<string, { ch: string; show: boolean; n?: number; on: boolean }>();
  entries.forEach((e, idx) =>
    [...e.word].forEach((ch, k) => {
      const at = `${e.across ? e.r : e.r + k},${e.across ? e.c + k : e.c}`;
      const prev = cell.get(at);
      cell.set(at, { ch, show: (prev?.show ?? false) || solved.has(e.pair.id), n: k === 0 ? e.n : prev?.n, on: (prev?.on ?? false) || idx === active });
    }),
  );
  const cur = entries[active];

  const submit = async () => {
    if (!cur || !typed.trim() || !input.current) return;
    const ok = letters(typed) === cur.word;
    const v = await answer(p, cur.pair, ok ? cur.pair.term : typed, input.current, { loseLife: false, base: 150 });
    setTyped("");
    if (!v.correct) return;
    const s = new Set(solved).add(cur.pair.id);
    setSolved(s);
    if (s.size === entries.length) return setTimeout(() => p.round.finish({ won: true }), 500);
    const next = entries.findIndex((e, i) => i > active && !s.has(e.pair.id));
    setActive(next >= 0 ? next : entries.findIndex((e) => !s.has(e.pair.id)));
    input.current.focus();
  };

  if (entries.length < 2) return <p className="arena-panel p-6 text-center text-muted">Not enough short terms on this topic for a crossword. Try another topic.</p>;
  return (
    <div className="space-y-5">
      <div className="arena-panel overflow-x-auto p-3">
        <div className="mx-auto grid w-fit gap-0.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(1.25rem, 2rem))` }} aria-hidden="true">
          {Array.from({ length: rows * cols }, (_, i) => {
            const x = cell.get(`${Math.floor(i / cols)},${i % cols}`);
            if (!x) return <span key={i} className="aspect-square" />;
            return (
              <span key={i} className={`relative grid aspect-square place-items-center rounded-md border font-display text-sm sm:text-base ${x.show ? "arena-pop border-mint bg-mint/25 text-ink" : x.on ? "border-brand bg-brand/10" : "border-line bg-surface"}`}>
                {x.n && <span className="absolute top-0 left-0.5 text-[9px] leading-none text-muted">{x.n}</span>}
                {x.show ? x.ch : ""}
              </span>
            );
          })}
        </div>
      </div>
      <div className="space-y-3">
        <form
          className="arena-panel flex gap-2 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label htmlFor="cw-answer" className="sr-only">
            Answer for clue {cur?.n} {cur?.across ? "across" : "down"}
          </label>
          <input ref={input} id="cw-answer" name="crossword" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={cur ? `${cur.n} ${cur.across ? "across" : "down"} (${cur.word.length})` : ""} className="min-w-0 flex-1 rounded-xl border-2 border-line px-3 py-2 font-display text-lg uppercase outline-none focus:border-brand" />
          <button type="submit" className="arena-btn rounded-xl bg-brand px-4 font-display text-white">
            Enter
          </button>
        </form>
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {entries.map((e, i) => (
            <li key={e.pair.id}>
              <button type="button" onClick={() => (setActive(i), input.current?.focus())} disabled={solved.has(e.pair.id)} aria-pressed={i === active} className="w-full rounded-xl px-3 py-2 text-left text-sm text-ink aria-pressed:bg-brand/10 disabled:text-muted disabled:line-through">
                <b>
                  {e.n} {e.across ? "across" : "down"}
                </b>{" "}
                ({e.word.length}) {e.pair.definition}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
