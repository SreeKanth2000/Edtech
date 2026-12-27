"use client";

import { useEffect, useState } from "react";
import { shuffle, type Item, type ItemOf } from "@/lib/arena/content";
import { answer, type GameProps } from "../engine/types";
import { Feedback } from "./kit";

/**
 * Four statements: three are true and one is false. Tap the false one. Each tap is checked as
 * "this statement is false", so a teacher's mission marks it like any true-or-false question.
 */
type Set4 = { statements: ItemOf<"tf">[]; wrong: string };

function makeSets(items: Item[], rnd: () => number): Set4[] {
  const tf = shuffle(items.filter((i): i is ItemOf<"tf"> => i.type === "tf"), rnd);
  const trues = tf.filter((i) => i.answer);
  const falses = tf.filter((i) => !i.answer);
  const sets: Set4[] = [];
  while (falses.length && trues.length >= 3 && sets.length < 8) {
    const wrong = falses.shift()!;
    sets.push({ statements: shuffle([wrong, ...trues.splice(0, 3)], rnd), wrong: wrong.id });
  }
  return sets;
}

export default function SpotTheMistake(p: GameProps) {
  const [sets] = useState(() => makeSets(p.items, p.rnd));
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => p.round.setup({ lives: 3, seconds: 150 }), [p.round]);
  const set = sets[i];
  if (!set) return <p className="arena-panel p-6 text-muted">There aren&rsquo;t enough true-or-false statements on this topic yet. Try another topic.</p>;
  const wrong = set.statements.find((s) => s.id === set.wrong)!;

  const tap = async (s: ItemOf<"tf">, el: HTMLElement) => {
    if (picked) return;
    setPicked(s.id);
    await answer(p, s, "false", el, { base: 200 });
  };
  const next = () => {
    setPicked(null);
    if (p.round.s.phase !== "play") return;
    if (i + 1 >= sets.length) p.round.finish({ won: true });
    else setI(i + 1);
  };

  return (
    <div key={i} className="arena-panel arena-unfold space-y-4 p-5 sm:p-7">
      <p className="flex justify-between text-sm font-semibold text-muted tabular-nums">
        <span>
          Set {i + 1} of {sets.length}
        </span>
        <span>One of these is false</span>
      </p>
      <ul className="grid gap-2">
        {set.statements.map((s) => (
          <li key={s.id}>
            <button type="button" disabled={Boolean(picked)} onClick={(e) => tap(s, e.currentTarget)} data-state={picked ? (s.id === set.wrong ? "right" : s.id === picked ? "wrong" : "dim") : undefined} className="arena-choice w-full rounded-2xl border-2 border-line bg-surface px-4 py-3 text-left font-semibold text-pretty text-ink">
              {s.statement}
            </button>
          </li>
        ))}
      </ul>
      {picked && (
        <div className="space-y-3">
          <Feedback good={picked === set.wrong} text={`${picked === set.wrong ? "Spotted." : "That one is true."} The false statement: “${wrong.statement}”${wrong.explain ? ` ${wrong.explain}` : ""}`} />
          <button type="button" autoFocus onClick={next} className="arena-btn w-full rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
            {i + 1 >= sets.length ? "See how you did" : "Next set"}
          </button>
        </div>
      )}
    </div>
  );
}
