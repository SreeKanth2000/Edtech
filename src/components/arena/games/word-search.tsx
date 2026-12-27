"use client";

import { useState } from "react";
import { answer, type GameProps } from "../engine/types";
import { gridWord, letters, pairsOf, type Pair } from "./pairs";

const N = 11;
const DIRS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [-1, 1],
];
type Placed = { pair: Pair; word: string; cells: number[] };

/** Hides up to eight terms across, down and diagonally, then fills the rest with letters. */
function build(pairs: Pair[], rnd: () => number) {
  const grid: string[] = Array(N * N).fill("");
  const placed: Placed[] = [];
  for (const pair of pairs) {
    const word = letters(pair.term);
    for (let tries = 0; tries < 120; tries++) {
      const [dr, dc] = DIRS[Math.floor(rnd() * DIRS.length)];
      const r0 = Math.floor(rnd() * N);
      const c0 = Math.floor(rnd() * N);
      const cells: number[] = [];
      let ok = true;
      for (let k = 0; k < word.length; k++) {
        const r = r0 + dr * k;
        const c = c0 + dc * k;
        if (r < 0 || r >= N || c < 0 || c >= N || (grid[r * N + c] && grid[r * N + c] !== word[k])) {
          ok = false;
          break;
        }
        cells.push(r * N + c);
      }
      if (!ok) continue;
      cells.forEach((cell, k) => (grid[cell] = word[k]));
      placed.push({ pair, word, cells });
      break;
    }
    if (placed.length >= 8) break;
  }
  const A = "ABCDEFGHIJKLMNOPRSTUW";
  for (let i = 0; i < grid.length; i++) if (!grid[i]) grid[i] = A[Math.floor(rnd() * A.length)];
  return { grid, placed };
}

/** Find the hidden terms: drag (or tap first and last letter) along a line. Definitions are the clues. */
export default function WordSearch(p: GameProps) {
  const [{ grid, placed }] = useState(() => build(pairsOf(p.items, 12, p.rnd, gridWord), p.rnd));
  const [found, setFound] = useState<Set<string>>(new Set());
  const [start, setStart] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  const line = (a: number, b: number) => {
    const [r0, c0, r1, c1] = [Math.floor(a / N), a % N, Math.floor(b / N), b % N];
    const dr = Math.sign(r1 - r0);
    const dc = Math.sign(c1 - c0);
    const len = Math.max(Math.abs(r1 - r0), Math.abs(c1 - c0)) + 1;
    if (!(r0 === r1 || c0 === c1 || Math.abs(r1 - r0) === Math.abs(c1 - c0))) return [];
    return Array.from({ length: len }, (_, k) => (r0 + dr * k) * N + (c0 + dc * k));
  };
  const sel = start != null && over != null ? line(start, over) : [];
  const foundCells = new Set(placed.filter((x) => found.has(x.pair.id)).flatMap((x) => x.cells));

  const finishAt = async (end: number, el: HTMLElement) => {
    if (start == null) return;
    const cells = line(start, end);
    setStart(null);
    setOver(null);
    if (cells.length < 3) return;
    const word = cells.map((c) => grid[c]).join("");
    const hit = placed.find((x) => !found.has(x.pair.id) && (x.word === word || x.word === [...word].reverse().join("")));
    if (!hit) return p.round.wrong(null, el, undefined, false);
    await answer(p, hit.pair, hit.pair.term, el, { loseLife: false, base: 150 });
    const f = new Set(found).add(hit.pair.id);
    setFound(f);
    if (f.size === placed.length) setTimeout(() => p.round.finish({ won: true }), 500);
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[auto_1fr]">
      <div
        className="arena-panel grid touch-none gap-0.5 p-3 select-none"
        style={{ gridTemplateColumns: `repeat(${N}, minmax(0, 1fr))` }}
        onPointerUp={() => {
          if (start != null && over == null) return;
        }}
        role="grid"
        aria-label="Word search grid"
      >
        {grid.map((ch, i) => (
          <button
            key={i}
            type="button"
            onPointerDown={(e) => {
              e.currentTarget.releasePointerCapture(e.pointerId);
              if (start == null) {
                setStart(i);
                setOver(i);
              } else finishAt(i, e.currentTarget);
            }}
            onPointerEnter={() => start != null && setOver(i)}
            onPointerUp={(e) => start != null && start !== i && finishAt(i, e.currentTarget)}
            className={`grid size-7 place-items-center rounded-md font-display text-sm sm:size-9 sm:text-base ${sel.includes(i) ? "bg-brand text-white" : foundCells.has(i) ? "bg-mint/40 text-ink" : "text-ink hover:bg-bg"}`}
          >
            {ch}
          </button>
        ))}
      </div>
      <ul className="space-y-2">
        {placed.map((x, n) => (
          <li key={x.pair.id} className={`rounded-2xl p-3 text-sm ${found.has(x.pair.id) ? "bg-mint/20 text-ink" : "bg-surface text-ink"}`}>
            <span className="font-semibold">{n + 1}. </span>
            {found.has(x.pair.id) ? <b>{x.pair.term}: </b> : <span className="text-muted">({x.word.length} letters) </span>}
            {x.pair.definition}
          </li>
        ))}
      </ul>
    </div>
  );
}
