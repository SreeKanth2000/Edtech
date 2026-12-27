"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { Item } from "@/lib/arena/content";
import { Choices, Prompt } from "../engine/question";
import { answer, type GameProps } from "../engine/types";

/**
 * A timed run of generated sums: every question is made fresh from the round's seeded random,
 * so no two rounds repeat. `make(rnd, n)` builds question n; `scene` draws the game's picture.
 */
export function Drill({
  p,
  seconds,
  make,
  scene,
  bonusTime = 0,
}: {
  p: GameProps;
  seconds: number;
  make: (rnd: () => number, n: number) => Item;
  scene?: (s: { n: number; streak: number; last: boolean | null; item: Item }) => ReactNode;
  /** Seconds added for each right answer. */
  bonusTime?: number;
}) {
  const [n, setN] = useState(0);
  const [item, setItem] = useState(() => make(p.rnd, 0));
  const [streak, setStreak] = useState(0);
  const [last, setLast] = useState<boolean | null>(null);
  const [reveal, setReveal] = useState<{ right: string; picked: string } | null>(null);
  useEffect(() => p.round.setup({ seconds }), [p.round, seconds]);

  const pick = async (a: string, el: HTMLElement) => {
    const v = await answer(p, item, a, el, { base: 100 + item.difficulty * 40, loseLife: false });
    setReveal({ right: v.right, picked: a });
    setLast(v.correct);
    setStreak((s) => (v.correct ? s + 1 : 0));
    if (v.correct && bonusTime) p.round.addTime(bonusTime * 1000);
    setTimeout(
      () => {
        setReveal(null);
        if (p.round.s.phase !== "play") return;
        setItem(make(p.rnd, n + 1));
        setN(n + 1);
      },
      v.correct ? 450 : 1600,
    );
  };

  return (
    <div className="space-y-4">
      {scene?.({ n, streak, last, item })}
      <div key={item.id} className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
        <p className="flex justify-between text-sm font-semibold text-muted tabular-nums">
          <span>Question {n + 1}</span>
          {streak > 1 && <span className="text-brand-strong">{streak} in a row</span>}
        </p>
        <Prompt item={item} />
        <Choices item={item} rnd={p.rnd} onPick={pick} reveal={reveal} disabled={Boolean(reveal)} />
        {reveal && reveal.right !== reveal.picked && item.explain && <p className="arena-unfold text-sm text-pretty text-muted">{item.explain}</p>}
      </div>
    </div>
  );
}
