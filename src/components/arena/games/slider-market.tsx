"use client";

import { useEffect, useId, useState } from "react";
import { fmt } from "@/lib/arena/content";
import type { GameProps } from "../engine/types";
import { between, Feedback, money, pick } from "./kit";

/**
 * A market with straight-line demand Q = a − bP. The player slides the price and watches quantity,
 * revenue (and profit, when there's a unit cost) respond live, then locks in a price.
 * Score follows how close they get to the best price.
 */
type Market = { name: string; a: number; b: number; cost: number; maxP: number };
const GOODS = ["concert tickets", "phone cases", "bubble tea", "gym passes", "bike hire", "board games", "cinema seats", "phone plans"];

function market(rnd: () => number, withCost: boolean): Market {
  const b = pick(rnd, [2, 4, 5, 10, 20]);
  const maxP = between(rnd, 6, 20) * 5; // demand reaches zero here
  const a = b * maxP;
  const cost = withCost ? Math.round((maxP * between(rnd, 15, 45)) / 100) : 0;
  return { name: pick(rnd, GOODS), a, b, cost, maxP };
}

export function SliderMarket({ p, mode }: { p: GameProps; mode: "revenue" | "profit" }) {
  const rounds = 5;
  const [r, setR] = useState(0);
  const [m, setM] = useState(() => market(p.rnd, mode === "profit"));
  const [price, setPrice] = useState(() => Math.round(m.maxP * 0.2));
  const [locked, setLocked] = useState<null | { share: number }>(null);
  const sid = useId();
  useEffect(() => p.round.setup({ seconds: 150 }), [p.round]);

  const q = Math.max(0, m.a - m.b * price);
  const revenue = price * q;
  const profit = (price - m.cost) * q;
  const best = mode === "revenue" ? m.maxP / 2 : (m.maxP + m.cost) / 2;
  const bestValue = mode === "revenue" ? best * (m.a - m.b * best) : (best - m.cost) * (m.a - m.b * best);
  const ped = q > 0 ? (m.b * price) / q : Infinity;
  const pedText = !Number.isFinite(ped) ? "no sales" : Math.abs(ped - 1) < 0.05 ? "unit elastic (PED = 1)" : ped > 1 ? `elastic (PED ${fmt(Math.round(ped * 100) / 100)})` : `inelastic (PED ${fmt(Math.round(ped * 100) / 100)})`;

  const lock = (el: HTMLElement) => {
    const value = mode === "revenue" ? revenue : profit;
    const share = bestValue > 0 ? Math.max(0, value / bestValue) : 0;
    setLocked({ share });
    if (share >= 0.97) p.round.right(null, el, 300);
    else if (share >= 0.85) p.round.right(null, el, 120);
    else p.round.wrong(null, el, `${money(best)}`, false);
  };
  const next = () => {
    setLocked(null);
    if (p.round.s.phase !== "play") return;
    if (r + 1 >= rounds) return p.round.finish({ won: true });
    const nm = market(p.rnd, mode === "profit");
    setM(nm);
    setPrice(Math.round(nm.maxP * 0.2));
    setR(r + 1);
  };

  // Chart: price on x, the measure on y.
  const W = 300, H = 120;
  const pts = Array.from({ length: 31 }, (_, i) => {
    const P = (m.maxP * i) / 30;
    const Q = Math.max(0, m.a - m.b * P);
    return { P, v: mode === "revenue" ? P * Q : (P - m.cost) * Q };
  });
  const top = Math.max(...pts.map((x) => x.v), 1);
  const x = (P: number) => 10 + (P / m.maxP) * (W - 20);
  const y = (v: number) => H - 10 - (Math.max(0, v) / top) * (H - 25);
  const path = pts.map((pt, i) => `${i ? "L" : "M"}${x(pt.P).toFixed(1)} ${y(pt.v).toFixed(1)}`).join(" ");
  const label = mode === "revenue" ? "Total revenue" : "Profit";

  return (
    <div key={r} className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
      <p className="flex justify-between text-sm font-semibold text-muted tabular-nums">
        <span>Market {r + 1} of {rounds}</span>
        <span>{mode === "revenue" ? "Find the price that earns the most revenue" : "Find the profit-maximising price"}</span>
      </p>
      <p className="text-balance font-display text-xl leading-snug text-ink">
        You sell {m.name}. If they were free, people would want {fmt(m.a)}; at {money(m.maxP)} nobody buys.
        {mode === "profit" && ` Each one costs you ${money(m.cost)} to supply.`}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto w-full max-w-lg" role="img" aria-label={`${label} against price. Your price gives ${label.toLowerCase()} of ${money(mode === "revenue" ? revenue : profit)}.`}>
        <path d={`M10 ${H - 10}H${W - 10}`} stroke="var(--color-line)" strokeWidth="1.5" />
        <path d={path} fill="none" stroke="var(--color-brand)" strokeWidth="2" strokeLinejoin="round" />
        {locked && <circle cx={x(best)} cy={y(bestValue)} r="5" fill="var(--color-mint)" stroke="var(--color-surface)" strokeWidth="2" />}
        <g className="arena-meter" style={{ transform: `translate(${x(price)}px, ${y(mode === "revenue" ? revenue : profit)}px)` }}>
          <circle r="6" fill="var(--color-coral)" stroke="var(--color-surface)" strokeWidth="2" />
        </g>
        <text x={W - 10} y={H - 1} textAnchor="end" fontSize="8" fill="var(--color-muted)">Price →</text>
        <text x="12" y="10" fontSize="8" fill="var(--color-muted)">{label}</text>
      </svg>
      <div>
        <label htmlFor={sid} className="flex justify-between text-sm font-semibold text-ink">
          <span>Your price</span>
          <span className="tabular-nums">{money(price)}</span>
        </label>
        <input id={sid} type="range" min={0} max={m.maxP} step={m.maxP > 60 ? 1 : 0.5} value={price} disabled={Boolean(locked)} onChange={(e) => setPrice(Number(e.target.value))} className="mt-2 w-full accent-[var(--color-brand)]" />
      </div>
      <dl className="grid grid-cols-3 gap-2 text-center">
        {[
          ["Sold", fmt(q)],
          [mode === "revenue" ? "Revenue" : "Profit", money(mode === "revenue" ? revenue : profit)],
          ["Demand here", pedText.split(" (")[0]],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl bg-bg px-2 py-2">
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="font-display text-lg text-ink tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {locked ? (
        <div className="space-y-3">
          <Feedback
            good={locked.share >= 0.85}
            text={
              mode === "revenue"
                ? `The best price was ${money(best)}, where demand is unit elastic: revenue peaks when PED = 1. At your price demand is ${pedText}. You earned ${Math.round(locked.share * 100)}% of the top revenue.`
                : `The best price was ${money(best)}, halfway between cost (${money(m.cost)}) and the price where sales stop (${money(m.maxP)}). You made ${Math.round(locked.share * 100)}% of the top profit.`
            }
          />
          <button type="button" autoFocus onClick={next} className="arena-btn w-full rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
            {r + 1 >= rounds ? "See how you did" : "Next market"}
          </button>
        </div>
      ) : (
        <button type="button" onClick={(e) => lock(e.currentTarget)} className="arena-btn w-full rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
          Lock in {money(price)}
        </button>
      )}
    </div>
  );
}
