"use client";

import { useEffect, useState } from "react";
import { shuffle } from "@/lib/arena/content";
import type { GameProps } from "../engine/types";
import { Feedback } from "./kit";

/**
 * You're the examiner: read the question, the mark scheme and a student's answer, then award
 * the marks. The exact mark scores most; one mark out still earns a little. Original scripts,
 * written in the style of short-answer and explain questions, not taken from any paper.
 */
type Script = { subject: "economics" | "business" | "accounting"; q: string; max: number; scheme: string[]; answer: string; mark: number; why: string };

const SCRIPTS: Script[] = [
  { subject: "economics", q: "Define opportunity cost.", max: 2, scheme: ["The next best alternative (1)", "given up / forgone when a choice is made (1)"], answer: "Opportunity cost is what you give up when you choose something.", mark: 1, why: "It has the idea of giving something up, but not that it's the next best alternative." },
  { subject: "economics", q: "Explain one reason why the demand for petrol is price inelastic.", max: 2, scheme: ["Identifies a reason: few close substitutes / a necessity for drivers (1)", "Explains: so a price rise causes a proportionately smaller fall in quantity demanded (1)"], answer: "Petrol has few close substitutes for people who drive to work, so when the price rises they still have to buy almost as much, and quantity demanded falls by a smaller percentage than the price rise.", mark: 2, why: "A clear reason and the link to a proportionately smaller change in quantity demanded." },
  { subject: "economics", q: "State two causes of demand-pull inflation.", max: 2, scheme: ["Any two: a rise in consumer spending, a rise in government spending, lower interest rates, a rise in exports, lower income tax (1 each)"], answer: "Higher wages and higher oil prices.", mark: 0, why: "Both are causes of cost-push inflation, not demand-pull." },
  { subject: "economics", q: "Explain how a subsidy to producers affects the market for electric cars.", max: 4, scheme: ["Lowers producers' costs of production (1)", "Supply shifts right / increases (1)", "Price falls (1)", "Quantity bought and sold rises (1)"], answer: "The subsidy reduces the cost of making electric cars so supply increases. This means the price of electric cars goes down.", mark: 3, why: "Cost, supply shift and price are all there; the rise in quantity is missing." },
  { subject: "economics", q: "Explain why a government might impose a tax on cigarettes.", max: 3, scheme: ["Cigarettes are a demerit good / create negative externalities (1)", "The tax raises the price, reducing consumption (1)", "Raises tax revenue that can fund healthcare (1)"], answer: "To raise money.", mark: 1, why: "Revenue is a valid reason, but there's no development: nothing on reducing consumption or the external costs." },
  { subject: "economics", q: "Define a public good and give one example.", max: 3, scheme: ["Non-excludable (1)", "Non-rival (1)", "Valid example, e.g. street lighting, national defence (1)"], answer: "A public good is non-excludable, meaning people can't be stopped from using it, and non-rival, so one person's use doesn't reduce what's left for others. An example is a lighthouse.", mark: 3, why: "Both characteristics, correctly explained, with a valid example." },
  { subject: "business", q: "State two advantages to a sole trader of being their own boss.", max: 2, scheme: ["Any two: keeps all the profit, makes decisions quickly, chooses own hours, close contact with customers (1 each)"], answer: "They keep all the profit and can make decisions fast.", mark: 2, why: "Two different valid advantages." },
  { subject: "business", q: "Explain one disadvantage of using piece rate to pay factory workers.", max: 2, scheme: ["Identifies: quality may fall (1)", "Explains: workers rush to make more units because they're paid per unit (1)"], answer: "Piece rate is when workers are paid for each item they make.", mark: 0, why: "This only defines piece rate; it gives no disadvantage." },
  { subject: "business", q: "Explain two benefits to a business of carrying out market research.", max: 4, scheme: ["Benefit identified, e.g. finds out what customers want (1) + developed (1)", "Second benefit, e.g. reduces the risk of launching a failed product (1) + developed (1)"], answer: "It helps the business find out what customers want, so it can design products people will actually buy. It also reduces risk.", mark: 3, why: "The first benefit is identified and developed; the second (reduced risk) is identified but not explained." },
  { subject: "business", q: "Calculate the break-even output: fixed costs $12,000, price $10, variable cost $4 per unit.", max: 2, scheme: ["Contribution per unit = $6 (1)", "Break-even = 12,000 ÷ 6 = 2,000 units (1)"], answer: "12,000 ÷ 10 = 1,200 units", mark: 0, why: "Divided by the price instead of the contribution; no marks for the method or the answer." },
  { subject: "business", q: "Define 'stakeholder'.", max: 2, scheme: ["A person or group (1)", "with an interest in / affected by the activities of a business (1)"], answer: "Any person or group who is affected by what a business does or has an interest in it, such as its workers or the local community.", mark: 2, why: "Both parts of the definition are there." },
  { subject: "accounting", q: "State the accounting equation.", max: 1, scheme: ["Assets = Capital + Liabilities (or an equivalent rearrangement) (1)"], answer: "Assets = Liabilities − Capital", mark: 0, why: "The signs are wrong: capital is added to liabilities, not subtracted." },
  { subject: "accounting", q: "Explain why a business records depreciation on its delivery van.", max: 2, scheme: ["The van loses value through use / wear and tear / age (1)", "Matches the cost of the van to the years it helps earn revenue (matching / accruals) (1)"], answer: "Because the van loses value each year from wear and tear, and depreciation spreads its cost over the years it is used to make money.", mark: 2, why: "Loss of value and the matching idea are both covered." },
  { subject: "accounting", q: "Calculate the current ratio: current assets $18,000, current liabilities $12,000.", max: 2, scheme: ["Method: 18,000 ÷ 12,000 (1)", "Answer: 1.5 : 1 (1)"], answer: "18,000 ÷ 12,000 = 1.5", mark: 2, why: "Correct method and answer. (Writing it as 1.5 : 1 is better style, but 1.5 earns the mark.)" },
  { subject: "accounting", q: "Explain one difference between a trade discount and a cash discount.", max: 2, scheme: ["Trade discount: given on the list price, e.g. for buying in bulk or to trade customers (1)", "Cash discount: given for paying early / within a set time (1)"], answer: "A cash discount is given for paying quickly.", mark: 1, why: "The cash discount is right, but there's nothing on the trade discount, so it isn't yet a difference." },
];

export default function MarkIt(p: GameProps) {
  const [deck] = useState(() => {
    const mine = SCRIPTS.filter((s) => s.subject === p.subject);
    return shuffle(mine.length >= 4 ? mine : SCRIPTS, p.rnd).slice(0, 6);
  });
  const [i, setI] = useState(0);
  const [given, setGiven] = useState<number | null>(null);
  useEffect(() => p.round.setup({}), [p.round]);
  const s = deck[i];
  if (!s) return null;

  const award = (m: number, el: HTMLElement) => {
    if (given != null) return;
    setGiven(m);
    if (m === s.mark) p.round.right(null, el, 100 + s.max * 40);
    else {
      p.round.wrong(null, el, `${s.mark} mark${s.mark === 1 ? "" : "s"}`, false);
      if (Math.abs(m - s.mark) === 1) p.round.bonus(40);
    }
  };
  const next = () => {
    setGiven(null);
    if (p.round.s.phase !== "play") return;
    if (i + 1 >= deck.length) p.round.finish({ won: true });
    else setI(i + 1);
  };

  return (
    <div key={i} className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
      <p className="flex justify-between text-sm font-semibold text-muted tabular-nums">
        <span>
          Script {i + 1} of {deck.length}
        </span>
        <span>You&rsquo;re the examiner</span>
      </p>
      <p className="text-balance font-display text-xl leading-snug text-ink">
        {s.q} <span className="text-muted">[{s.max}]</span>
      </p>
      <div className="rounded-2xl bg-bg p-4">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Mark scheme</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-ink">
          {s.scheme.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </div>
      <blockquote className="rounded-2xl border-l-4 border-brand bg-brand/5 p-4 text-pretty text-ink">
        <p className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">Student answer</p>
        {s.answer}
      </blockquote>
      <div>
        <p className="mb-2 text-sm font-semibold text-ink">How many marks?</p>
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: s.max + 1 }, (_, m) => (
            <button key={m} type="button" disabled={given != null} onClick={(e) => award(m, e.currentTarget)} data-state={given == null ? undefined : m === s.mark ? "right" : m === given ? "wrong" : "dim"} className="arena-choice h-12 min-w-12 rounded-2xl border-2 border-line bg-surface px-4 font-display text-xl text-ink tabular-nums">
              {m}
            </button>
          ))}
        </div>
      </div>
      {given != null && (
        <div className="space-y-3">
          <Feedback good={given === s.mark} text={`${s.mark} out of ${s.max}. ${s.why}`} />
          <button type="button" autoFocus onClick={next} className="arena-btn w-full rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
            {i + 1 >= deck.length ? "See how you did" : "Next script"}
          </button>
        </div>
      )}
    </div>
  );
}
