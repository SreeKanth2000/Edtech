"use client";

import { useState } from "react";
import { shuffle, type Item, type ItemOf } from "@/lib/arena/content";
import { sfx } from "../engine/sound";
import type { GameProps } from "../engine/types";

type Puzzle = { item: ItemOf<"sort">; cards: { text: string; odd: boolean }[]; group: string; oddGroup: string };

/** Builds rounds from sort sets: three cards from one group and one from another. */
function puzzles(items: Item[], rnd: () => number): Puzzle[] {
  const out: Puzzle[] = [];
  for (const it of shuffle(items, rnd)) {
    if (it.type !== "sort") continue;
    for (let b = 0; b < it.buckets.length && out.length < 12; b++) {
      const same = shuffle(it.items.filter((x) => x.bucket === b), rnd);
      const other = shuffle(it.items.filter((x) => x.bucket !== b), rnd);
      if (same.length < 3 || !other.length) continue;
      out.push({
        item: it,
        cards: shuffle([...same.slice(0, 3).map((x) => ({ text: x.text, odd: false })), { text: other[0].text, odd: true }], rnd),
        group: it.buckets[b],
        oddGroup: it.buckets[other[0].bucket],
      });
    }
  }
  return shuffle(out, rnd).slice(0, 10);
}

/**
 * Tap the card that doesn't belong. The answer is worked out from the sort set itself, so no
 * extra answer key is involved; the round is scored through the shared store.
 */
export default function OddOneOut(p: GameProps) {
  const [list] = useState(() => puzzles(p.items, p.rnd));
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const pz = list[i];
  if (!pz) return <p className="arena-panel p-6 text-center text-muted">No sorting sets on this topic yet. Try another topic.</p>;

  const pick = (n: number, el: HTMLElement) => {
    if (picked != null) return;
    setPicked(n);
    if (pz.cards[n].odd) p.round.right(pz.item, el, 120);
    else p.round.wrong(pz.item, el, `${pz.cards.find((c) => c.odd)!.text} (${pz.oddGroup}); the others are ${pz.group}`, false);
    sfx("tap");
    setTimeout(() => {
      setPicked(null);
      if (i + 1 >= list.length) p.round.finish();
      else setI(i + 1);
    }, 1100);
  };

  return (
    <div key={i} className="arena-panel arena-unfold space-y-4 p-5 sm:p-7">
      <p className="text-sm font-semibold text-muted tabular-nums">
        Round {i + 1} of {list.length} · {pz.item.prompt}
      </p>
      <p className="font-display text-2xl text-ink">Which one doesn&apos;t belong?</p>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {pz.cards.map((c, n) => (
          <button
            key={c.text}
            type="button"
            disabled={picked != null}
            onClick={(e) => pick(n, e.currentTarget)}
            data-state={picked == null ? "" : c.odd ? "right" : n === picked ? "wrong" : "dim"}
            className="arena-choice min-h-16 rounded-2xl border-2 border-line bg-surface px-4 py-3 text-left font-semibold text-ink"
          >
            {c.text}
          </button>
        ))}
      </div>
      {picked != null && (
        <p className="arena-pop text-sm text-ink">
          The odd one is <b>{pz.cards.find((c) => c.odd)!.text}</b>: it&apos;s {pz.oddGroup}. The others are {pz.group}.
        </p>
      )}
    </div>
  );
}
