"use client";

import { useState } from "react";
import { Choices, Prompt } from "../engine/question";
import { answer, type GameProps } from "../engine/types";

/** Every item once, in order, then the round ends. Used by the daily challenge. */
export default function QuizRun(p: GameProps) {
  const [i, setI] = useState(0);
  const [reveal, setReveal] = useState<{ right: string; picked: string } | null>(null);
  const item = p.items[i];
  if (!item) return null;

  const pick = async (a: string, el: HTMLElement) => {
    const v = await answer(p, item, a, el, { loseLife: false });
    setReveal({ right: v.right, picked: a });
    setTimeout(() => {
      setReveal(null);
      if (i + 1 >= p.items.length) p.round.finish();
      else setI(i + 1);
    }, v.correct ? 420 : 1100);
  };

  return (
    <div key={item.id} className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
      <p className="text-sm font-semibold text-muted tabular-nums">
        Question {i + 1} of {p.items.length}
      </p>
      <Prompt item={item} />
      <Choices item={item} rnd={p.rnd} onPick={pick} reveal={reveal} />
    </div>
  );
}
