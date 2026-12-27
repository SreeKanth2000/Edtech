"use client";

import { useEffect, useState } from "react";
import { CURVE_LABEL, type Curve, type Item, type ItemOf, type Move, type Shift } from "@/lib/arena/content";
import { answer, type GameProps } from "../engine/types";
import { curvesFor, DiagramSvg, Feedback } from "./kit";
import { useDeck } from "./use-deck";

const MOVES: { id: Move; label: string }[] = [
  { id: "up", label: "Rises" },
  { id: "down", label: "Falls" },
  { id: "same", label: "No change" },
];

/** An event hits a market: pick the curve, shift it, then call price and quantity. Two minutes. */
export default function ShiftTheCurve(p: GameProps) {
  const deck = useDeck(p, () => p.items.filter((i) => i.type === "diagram"));
  useEffect(() => p.round.setup({ seconds: 120 }), [p.round]);
  const item = deck.current as ItemOf<"diagram"> | null;
  if (!item) return null;
  return <Event key={deck.key} p={p} item={item} next={deck.next} />;
}

function Event({ p, item, next }: { p: GameProps; item: ItemOf<"diagram">; next: () => void }) {
  const [curve, setCurve] = useState<Curve | null>(null);
  const [shift, setShift] = useState<Shift | null>(null);
  const [price, setPrice] = useState<Move | null>(null);
  const [qty, setQty] = useState<Move | null>(null);
  const [verdict, setVerdict] = useState<{ correct: boolean; right: string } | null>(null);
  const macro = !["demand", "supply"].includes(item.curve);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (verdict || !curve) return;
      if (e.key === "ArrowLeft") setShift("left");
      if (e.key === "ArrowRight") setShift("right");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [curve, verdict]);

  const submit = async (el: HTMLElement) => {
    if (!curve || !shift || !price || !qty) return;
    const v = await answer(p, item as Item, `${curve}|${shift}|${price}|${qty}`, el, { base: 200, loseLife: false });
    setVerdict(v);
  };

  return (
    <div className="arena-panel arena-unfold grid gap-5 p-5 sm:grid-cols-[1fr_1.1fr] sm:p-7">
      <div>
        <p className="text-sm font-semibold text-muted">{item.market} market</p>
        <p className="mt-1 text-balance font-display text-2xl leading-snug text-ink">{item.event}</p>
        <div className="mt-4 grid place-items-center rounded-3xl bg-bg/60 p-3">
          <DiagramSvg macro={macro} moved={curve && shift ? { curve, shift } : null} highlight={curve} label={`${macro ? "AD/AS" : "Supply and demand"} diagram${curve && shift ? `: ${CURVE_LABEL[curve]} shifted ${shift}` : ""}`} />
        </div>
      </div>
      <div className="space-y-4">
        <Step n={1} title="Which curve moves?">
          {curvesFor(item.curve).map((c) => (
            <Opt key={c} on={curve === c} disabled={Boolean(verdict)} onClick={() => setCurve(c)}>
              {CURVE_LABEL[c]}
            </Opt>
          ))}
        </Step>
        <Step n={2} title="Which way?" hint="← → keys work too">
          <Opt on={shift === "left"} disabled={!curve || Boolean(verdict)} onClick={() => setShift("left")}>
            ← Left
          </Opt>
          <Opt on={shift === "right"} disabled={!curve || Boolean(verdict)} onClick={() => setShift("right")}>
            Right →
          </Opt>
        </Step>
        <Step n={3} title={macro ? "Price level" : "Price"}>
          {MOVES.map((m) => (
            <Opt key={m.id} on={price === m.id} disabled={!shift || Boolean(verdict)} onClick={() => setPrice(m.id)}>
              {m.label}
            </Opt>
          ))}
        </Step>
        <Step n={4} title={macro ? "Real GDP" : "Quantity"}>
          {MOVES.map((m) => (
            <Opt key={m.id} on={qty === m.id} disabled={!shift || Boolean(verdict)} onClick={() => setQty(m.id)}>
              {m.label}
            </Opt>
          ))}
        </Step>
        {verdict ? (
          <div className="space-y-3">
            <Feedback good={verdict.correct} text={verdict.correct ? `Right. ${item.explain ?? ""}` : `Not quite: ${verdict.right}. ${item.explain ?? ""}`} />
            <button type="button" autoFocus onClick={next} className="arena-btn w-full rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
              Next event
            </button>
          </div>
        ) : (
          <button type="button" disabled={!price || !qty} onClick={(e) => submit(e.currentTarget)} className="arena-btn w-full rounded-full bg-brand px-6 py-3 font-display text-lg text-white disabled:opacity-50">
            Lock it in
          </button>
        )}
      </div>
    </div>
  );
}

export function Step({ n, title, hint, children }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="flex w-full items-baseline justify-between text-sm font-semibold text-ink">
        <span>
          <span className="mr-1.5 text-muted tabular-nums">{n}.</span>
          {title}
        </span>
        {hint && <span className="text-xs font-normal text-muted">{hint}</span>}
      </legend>
      <div className="mt-2 flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

export function Opt({ on, disabled, onClick, children }: { on: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick} className={`arena-choice rounded-2xl border-2 px-4 py-2 font-semibold ${on ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink"} disabled:opacity-50`}>
      {children}
    </button>
  );
}
