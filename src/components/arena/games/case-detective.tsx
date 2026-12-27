"use client";

import { useEffect, useState } from "react";
import { shuffle, type ItemOf } from "@/lib/arena/content";
import { answer, type GameProps } from "../engine/types";
import { Feedback } from "./kit";

/**
 * A case unfolds in steps: read the setup, choose the best decision at each step and see why.
 * Up to three cases a round. Each step is checked on its own, so a mission marks every decision.
 */
export default function CaseDetective(p: GameProps) {
  const [cases] = useState(() => shuffle(p.items.filter((i): i is ItemOf<"scenario"> => i.type === "scenario"), p.rnd).slice(0, 3));
  const [c, setC] = useState(0);
  const [s, setS] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [order, setOrder] = useState(() => (cases[0] ? shuffle(cases[0].steps[0].choices.map((_, k) => k), p.rnd) : []));
  useEffect(() => p.round.setup({}), [p.round]);
  const item = cases[c];
  if (!item) return null;
  const step = item.steps[s];

  const choose = async (k: number, el: HTMLElement) => {
    if (picked != null) return;
    setPicked(k);
    await answer(p, item, `${s}:${k}`, el, { base: 200, loseLife: false });
  };
  const next = () => {
    setPicked(null);
    if (p.round.s.phase !== "play") return;
    if (s + 1 < item.steps.length) {
      setS(s + 1);
      setOrder(shuffle(item.steps[s + 1].choices.map((_, k) => k), p.rnd));
    } else if (c + 1 < cases.length) {
      setC(c + 1);
      setS(0);
      setOrder(shuffle(cases[c + 1].steps[0].choices.map((_, k) => k), p.rnd));
    } else p.round.finish({ won: true });
  };

  const chosen = picked != null ? step.choices[picked] : null;
  const best = step.choices.find((x) => x.best);
  const last = s + 1 >= item.steps.length && c + 1 >= cases.length;

  return (
    <div className="space-y-4">
      <article className="arena-panel space-y-2 p-5 sm:p-7">
        <p className="text-sm font-semibold text-muted">
          Case {c + 1} of {cases.length}
        </p>
        <h2 className="text-balance font-display text-2xl leading-tight text-ink">{item.title}</h2>
        <p className="text-pretty text-ink/90">{item.setup}</p>
      </article>
      <div key={`${c}-${s}`} className="arena-panel arena-unfold space-y-4 p-5 sm:p-7">
        <p className="flex justify-between text-sm font-semibold text-muted tabular-nums">
          <span>
            Decision {s + 1} of {item.steps.length}
          </span>
        </p>
        <p className="text-balance font-display text-xl leading-snug text-ink">{step.prompt}</p>
        <div className="grid gap-2">
          {order.map((k) => {
            const ch = step.choices[k];
            const state = picked == null ? undefined : ch.best ? "right" : k === picked ? "wrong" : "dim";
            return (
              <button key={k} type="button" disabled={picked != null} onClick={(e) => choose(k, e.currentTarget)} data-state={state} className="arena-choice rounded-2xl border-2 border-line bg-surface px-4 py-3 text-left font-semibold text-pretty text-ink">
                {ch.text}
              </button>
            );
          })}
        </div>
        {chosen && (
          <div className="space-y-3">
            <Feedback good={chosen.best} text={chosen.best ? chosen.feedback : `${chosen.feedback} The better call: ${best?.text}. ${best?.feedback ?? ""}`} />
            <button type="button" autoFocus onClick={next} className="arena-btn w-full rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
              {last ? "Close the case" : s + 1 < item.steps.length ? "Next decision" : "Next case"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
