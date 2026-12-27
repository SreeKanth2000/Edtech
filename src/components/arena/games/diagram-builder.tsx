"use client";

import { useEffect, useState } from "react";
import { CURVE_LABEL, shuffle, type Curve, type Item, type ItemOf, type Move, type Shift } from "@/lib/arena/content";
import { answer, type GameProps } from "../engine/types";
import { curvesFor, DiagramSvg, Feedback } from "./kit";
import { Opt, Step } from "./shift-the-curve";

const DOTS: { price: Move; quantity: Move }[] = [
  { price: "up", quantity: "up" },
  { price: "up", quantity: "down" },
  { price: "down", quantity: "up" },
  { price: "down", quantity: "down" },
  { price: "up", quantity: "same" },
  { price: "down", quantity: "same" },
  { price: "same", quantity: "up" },
  { price: "same", quantity: "down" },
];

/** Build each diagram: choose the curve, shift it, then tap where the new equilibrium lands. Three lives. */
export default function DiagramBuilder(p: GameProps) {
  const [deck] = useState(() => shuffle(p.items.filter((i) => i.type === "diagram"), p.rnd).slice(0, 8) as ItemOf<"diagram">[]);
  const [i, setI] = useState(0);
  useEffect(() => p.round.setup({ lives: 3 }), [p.round]);
  const item = deck[i];
  if (!item) return null;
  const next = () => {
    if (p.round.s.phase !== "play") return;
    if (i + 1 >= deck.length) p.round.finish({ won: true });
    else setI(i + 1);
  };
  return (
    <div className="space-y-3">
      <p className="text-center text-sm font-semibold text-muted tabular-nums">
        Diagram {i + 1} of {deck.length}
      </p>
      <Build key={item.id} p={p} item={item} next={next} />
    </div>
  );
}

function Build({ p, item, next }: { p: GameProps; item: ItemOf<"diagram">; next: () => void }) {
  const [curve, setCurve] = useState<Curve | null>(null);
  const [shift, setShift] = useState<Shift | null>(null);
  const [dot, setDot] = useState<{ price: Move; quantity: Move } | null>(null);
  const [verdict, setVerdict] = useState<{ correct: boolean; right: string } | null>(null);
  const macro = !["demand", "supply"].includes(item.curve);

  const place = async (d: { price: Move; quantity: Move }, el: Element) => {
    if (!curve || !shift || verdict) return;
    setDot(d);
    const v = await answer(p, item as Item, `${curve}|${shift}|${d.price}|${d.quantity}`, el, { base: 250 });
    setVerdict(v);
  };

  return (
    <div className="arena-panel arena-unfold grid gap-5 p-5 sm:grid-cols-[1.2fr_1fr] sm:p-7">
      <div className="grid place-items-center rounded-3xl bg-bg/60 p-3">
        <DiagramSvg
          macro={macro}
          moved={curve && shift ? { curve, shift } : null}
          highlight={curve}
          dots={curve && shift ? DOTS : undefined}
          chosenDot={dot}
          onDot={place}
          label={`${item.market}: ${item.event}. ${curve && shift ? "Tap the new equilibrium." : "Choose the curve and the shift first."}`}
        />
        {curve && shift && !verdict && <p className="mt-2 text-sm font-semibold text-brand-strong">Now tap where the new equilibrium is.</p>}
      </div>
      <div className="space-y-4">
        <div>
          <p className="text-sm font-semibold text-muted">{item.market} market</p>
          <p className="mt-1 text-balance font-display text-xl leading-snug text-ink">{item.event}</p>
        </div>
        <Step n={1} title="Which curve moves?">
          {curvesFor(item.curve).map((c) => (
            <Opt key={c} on={curve === c} disabled={Boolean(verdict)} onClick={() => setCurve(c)}>
              {CURVE_LABEL[c]}
            </Opt>
          ))}
        </Step>
        <Step n={2} title="Shift it">
          <Opt on={shift === "left"} disabled={!curve || Boolean(verdict)} onClick={() => setShift("left")}>
            ← Left
          </Opt>
          <Opt on={shift === "right"} disabled={!curve || Boolean(verdict)} onClick={() => setShift("right")}>
            Right →
          </Opt>
        </Step>
        {verdict && (
          <div className="space-y-3">
            <Feedback good={verdict.correct} text={verdict.correct ? `Built. ${item.explain ?? ""}` : `Not quite: ${verdict.right}. ${item.explain ?? ""}`} />
            <button type="button" autoFocus onClick={next} className="arena-btn w-full rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
              Next diagram
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
