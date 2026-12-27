"use client";

import { useEffect, useState } from "react";
import { shuffle, type Item, type ItemOf } from "@/lib/arena/content";
import { answer, type GameProps } from "../engine/types";
import { Feedback, OrderPuzzle } from "./kit";

/**
 * Put steps in order: supply chains (process), cause and effect (chain) or formulas (formula).
 * Each puzzle is one question; a whole run is a set of puzzles against the clock.
 */
export function OrderGame({ p, seconds, title, link, cheer, count = 8 }: { p: GameProps; seconds: number; title: string; link: string; cheer: string; count?: number }) {
  const [deck] = useState(() => shuffle(p.items.filter((i) => i.type === "order"), p.rnd).slice(0, count) as ItemOf<"order">[]);
  const [i, setI] = useState(0);
  const [verdict, setVerdict] = useState<{ correct: boolean } | null>(null);
  useEffect(() => p.round.setup({ seconds }), [p.round, seconds]);
  const item = deck[i];
  if (!item) return null;

  const submit = async (a: string, el: HTMLElement) => {
    const v = await answer(p, item as Item, a, el, { base: 60 * item.steps.length, loseLife: false });
    setVerdict(v);
  };
  const next = () => {
    setVerdict(null);
    if (i + 1 >= deck.length) p.round.finish({ won: true });
    else setI(i + 1);
  };

  return (
    <div key={item.id} className={`arena-panel arena-unfold space-y-4 p-5 sm:p-7 ${verdict?.correct ? "arena-ripple" : ""}`}>
      <p className="flex justify-between text-sm font-semibold text-muted tabular-nums">
        <span>{title}</span>
        <span>
          {i + 1} of {deck.length}
        </span>
      </p>
      <p className="text-balance font-display text-2xl leading-snug text-ink">{item.prompt}</p>
      <OrderPuzzle steps={item.steps} rnd={p.rnd} onSubmit={submit} reveal={verdict ? item.steps : null} link={link} />
      {verdict && (
        <div className="space-y-3">
          <Feedback good={verdict.correct} text={verdict.correct ? `${cheer} ${item.explain ?? ""}` : (item.explain ?? "Compare your order with the right one above.")} />
          <button type="button" autoFocus onClick={next} className="arena-btn w-full rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
            {i + 1 >= deck.length ? "Finish" : "Next puzzle"}
          </button>
        </div>
      )}
    </div>
  );
}
