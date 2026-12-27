"use client";

import { useEffect, useState } from "react";
import { fmt, type Item, type ItemOf } from "@/lib/arena/content";
import { answer, type GameProps } from "../engine/types";
import { Feedback } from "./kit";
import { useDeck } from "./use-deck";

/** Post each transaction: pick the account to debit and the one to credit. The scales balance when both sides are in. */
export default function BalanceIt(p: GameProps) {
  const deck = useDeck(p, () => p.items.filter((i) => i.type === "ledger"));
  useEffect(() => p.round.setup({ seconds: 150 }), [p.round]);
  const item = deck.current as ItemOf<"ledger"> | null;
  if (!item) return null;
  return <Post key={deck.key} p={p} item={item} next={deck.next} />;
}

function Post({ p, item, next }: { p: GameProps; item: ItemOf<"ledger">; next: () => void }) {
  const [dr, setDr] = useState<string | null>(null);
  const [cr, setCr] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<{ correct: boolean; right: string } | null>(null);
  const tilt = dr && cr ? 0 : dr ? -8 : cr ? 8 : 0;

  const choose = (a: string) => {
    if (verdict) return;
    if (!dr) setDr(a);
    else if (!cr && a !== dr) setCr(a);
  };
  const check = async (el: HTMLElement) => {
    if (!dr || !cr) return;
    setVerdict(await answer(p, item as Item, `${dr}|${cr}`, el, { base: 150, loseLife: false }));
  };

  return (
    <div className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
      <p className="text-balance font-display text-2xl leading-snug text-ink">{item.transaction}</p>
      <svg viewBox="0 0 240 90" className="mx-auto w-full max-w-sm" role="img" aria-label={dr && cr ? "The scales balance" : "The scales are waiting for both entries"}>
        <path d="M120 85V30" stroke="var(--color-ink)" strokeWidth="3" />
        <path d="M95 86h50" stroke="var(--color-ink)" strokeWidth="3" strokeLinecap="round" />
        <g className={`arena-scale ${verdict && !verdict.correct ? "arena-wobble" : ""}`} style={{ transform: `rotate(${tilt}deg)`, transformOrigin: "120px 30px" }}>
          <path d="M40 30h160" stroke="var(--color-ink)" strokeWidth="3" strokeLinecap="round" />
          <path d="M40 30l-18 28h36zM200 30l-18 28h36z" fill="var(--color-bg)" stroke="var(--color-ink)" strokeWidth="1.5" />
          <text x="40" y="74" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--color-brand-strong)">
            Dr {dr ?? "?"}
          </text>
          <text x="200" y="74" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--color-coral)">
            Cr {cr ?? "?"}
          </text>
        </g>
      </svg>
      <p className="text-center text-sm text-muted">
        {!dr ? "Tap the account to debit." : !cr ? "Now tap the account to credit." : verdict ? "" : `Debit ${dr}, credit ${cr}: ${fmt(item.amount)}. Check it.`}
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {item.accounts.map((a) => {
          const role = a === dr ? "Dr" : a === cr ? "Cr" : null;
          return (
            <button key={a} type="button" disabled={Boolean(verdict) || (Boolean(dr) && Boolean(cr) && !role)} onClick={() => choose(a)} aria-pressed={Boolean(role)} className={`arena-choice flex items-center justify-between gap-2 rounded-2xl border-2 px-4 py-3 text-left font-semibold ${role === "Dr" ? "border-brand bg-brand/10" : role === "Cr" ? "border-coral bg-coral/10" : "border-line bg-surface"} text-ink`}>
              {a}
              {role && <span className="rounded-full bg-surface px-2 py-0.5 text-xs">{role}</span>}
            </button>
          );
        })}
      </div>
      {verdict ? (
        <div className="space-y-3">
          <Feedback good={verdict.correct} text={verdict.correct ? `Balanced. ${item.explain ?? ""}` : `${verdict.right}. ${item.explain ?? ""}`} />
          <button type="button" autoFocus onClick={next} className="arena-btn w-full rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
            Next transaction
          </button>
        </div>
      ) : (
        <div className="flex justify-end gap-2">
          {(dr || cr) && (
            <button type="button" onClick={() => (setDr(null), setCr(null))} className="arena-btn rounded-full border-2 border-line bg-surface px-5 py-2.5 font-display text-ink">
              Clear
            </button>
          )}
          <button type="button" disabled={!dr || !cr} onClick={(e) => check(e.currentTarget)} className="arena-btn rounded-full bg-brand px-6 py-2.5 font-display text-lg text-white disabled:opacity-50">
            Post it
          </button>
        </div>
      )}
    </div>
  );
}
