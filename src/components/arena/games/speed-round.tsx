"use client";

import { useEffect, useState } from "react";
import { adaptTo } from "@/lib/arena/content";
import { Choices, Prompt } from "../engine/question";
import { answer, type GameProps } from "../engine/types";
import { useDeck } from "./use-deck";

/** Sixty seconds, one question at a time. Streaks raise the multiplier; a wrong answer only breaks the streak. */
export default function SpeedRound(p: GameProps) {
  const deck = useDeck(p, () => adaptTo(["mcq", "tf", "gap"], p.items, p.rnd));
  useEffect(() => p.round.setup({ seconds: 60 }), [p.round]);
  const [reveal, setReveal] = useState<{ right: string; picked: string } | null>(null);
  const item = deck.current;
  if (!item) return null;

  const pick = async (a: string, el: HTMLElement) => {
    const v = await answer(p, item, a, el, { loseLife: false });
    setReveal({ right: v.right, picked: a });
    setTimeout(() => {
      setReveal(null);
      deck.next();
    }, v.correct ? 260 : 700);
  };

  return (
    <div key={deck.key} className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
      <Prompt item={item} />
      <Choices key={deck.key} item={item} rnd={p.rnd} onPick={pick} reveal={reveal} />
    </div>
  );
}
