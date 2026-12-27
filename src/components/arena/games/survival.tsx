"use client";

import { useEffect, useState } from "react";
import { adaptTo } from "@/lib/arena/content";
import { Choices, Prompt } from "../engine/question";
import { answer, type GameProps } from "../engine/types";
import { useRound } from "../engine/store";

/** Three lives; questions climb from warm-up to stretch. Clear the deck to win. */
export default function Survival(p: GameProps) {
  const [deck] = useState(() => adaptTo(["mcq", "tf", "gap", "numeric"], p.items, p.rnd).sort((a, b) => a.difficulty - b.difficulty).slice(0, 30));
  useEffect(() => p.round.setup({ lives: 3 }), [p.round]);
  const [i, setI] = useState(0);
  const [reveal, setReveal] = useState<{ right: string; picked: string } | null>(null);
  const correct = useRound(p.round, (s) => s.correct);
  const item = deck[i];
  if (!item) return null;
  const tier = Math.floor(correct / 5) + 1;

  const pick = async (a: string, el: HTMLElement) => {
    const v = await answer(p, item, a, el, { base: 100 + item.difficulty * 50 });
    setReveal({ right: v.right, picked: a });
    setTimeout(() => {
      setReveal(null);
      if (p.round.s.phase !== "play") return;
      if (i + 1 >= deck.length) p.round.finish({ won: true });
      else setI(i + 1);
    }, v.correct ? 320 : 1000);
  };

  return (
    <div key={item.id} className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
      <p className="flex justify-between text-sm font-semibold text-muted tabular-nums">
        <span>
          Question {i + 1} of {deck.length}
        </span>
        <span>Tier {tier}</span>
      </p>
      <Prompt item={item} />
      <Choices item={item} rnd={p.rnd} onPick={pick} reveal={reveal} />
    </div>
  );
}
