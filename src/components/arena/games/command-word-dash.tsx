"use client";

import { useEffect, useState } from "react";
import { adaptTo } from "@/lib/arena/content";
import { Choices, Prompt } from "../engine/question";
import { answer, type GameProps } from "../engine/types";

/**
 * Define, explain, analyse, evaluate: what does each command word ask for? A 60-second dash;
 * every right answer adds two seconds. Term pairs become "which word matches" questions.
 */
export default function CommandWordDash(p: GameProps) {
  const [deck] = useState(() => adaptTo(["mcq"], p.items, p.rnd));
  const [i, setI] = useState(0);
  const [reveal, setReveal] = useState<{ right: string; picked: string } | null>(null);
  useEffect(() => p.round.setup({ seconds: 60 }), [p.round]);
  const item = deck.length ? deck[i % deck.length] : null;
  if (!item) return null;

  const pick = async (a: string, el: HTMLElement) => {
    const v = await answer(p, item, a, el, { base: 100, loseLife: false });
    if (v.correct) p.round.addTime(2000);
    setReveal({ right: v.right, picked: a });
    setTimeout(
      () => {
        setReveal(null);
        if (p.round.s.phase === "play") setI(i + 1);
      },
      v.correct ? 300 : 1100,
    );
  };

  return (
    <div key={`${item.id}-${i}`} className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
      <p className="flex justify-between text-sm font-semibold text-muted tabular-nums">
        <span>Command word {i + 1}</span>
        <span>Right answers add 2 seconds</span>
      </p>
      <Prompt item={item} />
      <Choices item={item} rnd={p.rnd} onPick={pick} reveal={reveal} disabled={Boolean(reveal)} />
    </div>
  );
}
