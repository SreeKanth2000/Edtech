"use client";

import { useEffect, useState } from "react";
import { shuffle, type Item, type ItemOf } from "@/lib/arena/content";
import { answer, type GameProps } from "../engine/types";
import { Feedback, SortPuzzle } from "./kit";

/** Sort every card into its group. Each correctly placed card scores; a perfect sort scores a bonus. */
export default function SortItOut(p: GameProps) {
  const [deck] = useState(() => shuffle(p.items.filter((i) => i.type === "sort"), p.rnd).slice(0, 6) as ItemOf<"sort">[]);
  const [i, setI] = useState(0);
  const [result, setResult] = useState<{ correct: boolean; placed: number } | null>(null);
  useEffect(() => p.round.setup({ seconds: 150 }), [p.round]);
  const item = deck[i];
  if (!item) return null;
  const truth = Object.fromEntries(item.items.map((x) => [x.text, x.bucket]));

  const submit = async (a: string, el: HTMLElement) => {
    const given = JSON.parse(a) as Record<string, number>;
    const placed = item.items.filter((x) => given[x.text] === x.bucket).length;
    const v = await answer(p, item as Item, a, el, { base: 200, loseLife: false });
    if (!v.correct) p.round.bonus(placed * 15);
    setResult({ correct: v.correct, placed });
  };
  const next = () => {
    setResult(null);
    if (i + 1 >= deck.length) p.round.finish({ won: true });
    else setI(i + 1);
  };

  return (
    <div key={item.id} className="arena-panel arena-unfold space-y-4 p-5 sm:p-7">
      <p className="flex justify-between text-sm font-semibold text-muted tabular-nums">
        <span>Tap a card, then its group</span>
        <span>
          {i + 1} of {deck.length}
        </span>
      </p>
      <p className="text-balance font-display text-2xl leading-snug text-ink">{item.prompt}</p>
      <SortPuzzle buckets={item.buckets} cards={item.items.map((x) => x.text)} rnd={p.rnd} onSubmit={submit} reveal={result ? truth : null} />
      {result && (
        <div className="space-y-3">
          <Feedback good={result.correct} text={result.correct ? "Perfect sort!" : `${result.placed} of ${item.items.length} in the right group. The red ones belong elsewhere.`} />
          <button type="button" autoFocus onClick={next} className="arena-btn w-full rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
            {i + 1 >= deck.length ? "Finish" : "Next set"}
          </button>
        </div>
      )}
    </div>
  );
}
