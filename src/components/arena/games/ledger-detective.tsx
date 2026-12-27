"use client";

import { useEffect, useState } from "react";
import { fmt, shuffle, type Item, type ItemOf } from "@/lib/arena/content";
import { answer, type GameProps } from "../engine/types";
import { Feedback } from "./kit";

/** Twelve entries, some posted the wrong way round. Call each one before the audit. Three lives. */
export default function LedgerDetective(p: GameProps) {
  const [cases] = useState(() =>
    shuffle(p.items.filter((i) => i.type === "ledger"), p.rnd)
      .slice(0, 12)
      .map((item) => ({ item: item as ItemOf<"ledger">, reversed: p.rnd() < 0.5 })),
  );
  const [i, setI] = useState(0);
  const [verdict, setVerdict] = useState<{ correct: boolean } | null>(null);
  useEffect(() => p.round.setup({ lives: 3 }), [p.round]);
  const c = cases[i];
  if (!c) return null;
  const { item, reversed } = c;
  const shownDr = reversed ? item.credit : item.debit;
  const shownCr = reversed ? item.debit : item.credit;

  const call = async (saysCorrect: boolean, el: HTMLElement) => {
    const right = saysCorrect === !reversed;
    const given = right ? `${item.debit}|${item.credit}` : `${item.credit}|${item.debit}`;
    setVerdict(await answer(p, item as Item, given, el, { base: 120 }));
  };
  const next = () => {
    setVerdict(null);
    if (p.round.s.phase !== "play") return;
    if (i + 1 >= cases.length) p.round.finish({ won: true });
    else setI(i + 1);
  };

  return (
    <div key={item.id + i} className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
      <p className="flex justify-between text-sm font-semibold text-muted tabular-nums">
        <span>Entry {i + 1} of {cases.length}</span>
        <span>Find the reversed entries</span>
      </p>
      <p className="text-balance font-display text-xl leading-snug text-ink">{item.transaction}</p>
      <table className="w-full overflow-hidden rounded-2xl border-2 border-line text-left">
        <caption className="sr-only">The journal entry as posted</caption>
        <thead className="bg-bg text-sm text-muted">
          <tr>
            <th className="px-4 py-2 font-semibold">Account</th>
            <th className="px-4 py-2 text-right font-semibold">Debit</th>
            <th className="px-4 py-2 text-right font-semibold">Credit</th>
          </tr>
        </thead>
        <tbody className="font-semibold text-ink tabular-nums">
          <tr className="border-t border-line">
            <td className="px-4 py-2.5">{shownDr}</td>
            <td className="px-4 py-2.5 text-right">{fmt(item.amount)}</td>
            <td className="px-4 py-2.5 text-right" />
          </tr>
          <tr className="border-t border-line">
            <td className="px-4 py-2.5 pl-8">{shownCr}</td>
            <td className="px-4 py-2.5 text-right" />
            <td className="px-4 py-2.5 text-right">{fmt(item.amount)}</td>
          </tr>
        </tbody>
      </table>
      {verdict ? (
        <div className="space-y-3">
          <Feedback good={verdict.correct} text={`${reversed ? "It was reversed." : "It was posted correctly."} The right entry: debit ${item.debit}, credit ${item.credit}. ${item.explain ?? ""}`} />
          <button type="button" autoFocus onClick={next} className="arena-btn w-full rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
            Next entry
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={(e) => call(true, e.currentTarget)} className="arena-choice rounded-2xl border-2 border-line bg-surface px-4 py-3 font-display text-lg text-ink">
            Correct
          </button>
          <button type="button" onClick={(e) => call(false, e.currentTarget)} className="arena-choice rounded-2xl border-2 border-line bg-surface px-4 py-3 font-display text-lg text-ink">
            Reversed
          </button>
        </div>
      )}
    </div>
  );
}
