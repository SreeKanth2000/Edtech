"use client";

import { useState } from "react";
import { fmt, shuffle, type Curve, type Item, type Move, type Shift } from "@/lib/arena/content";

/**
 * Shared pieces for the thinking, story and exam games: items for games that make their own
 * questions, tap-to-order and tap-to-sort puzzles, a supply-and-demand diagram, a ledger picker
 * and meters for simulations. Everything reports answers as the plain strings the judge expects.
 */

// ───────────── Items for generated games ─────────────

const LEVELS: Item["levels"] = ["igcse", "alevel", "ib"];
type Subj = Item["subject"];
const subj = (s: string): Subj => (s === "business" || s === "accounting" ? s : "economics");

export function numItem(o: { id: string; subject: string; topic: string; q: string; answer: number; unit?: string; tolerance?: number; working?: string; difficulty?: 1 | 2 | 3; explain?: string }): Item {
  return { type: "numeric", id: o.id, subject: subj(o.subject), levels: LEVELS, topic: o.topic, difficulty: o.difficulty ?? 2, q: o.q, answer: o.answer, unit: o.unit, tolerance: o.tolerance, working: o.working, explain: o.explain ?? o.working };
}

export function mcqItem(o: { id: string; subject: string; topic: string; q: string; options: string[]; answer: number; difficulty?: 1 | 2 | 3; explain?: string }): Item {
  return { type: "mcq", id: o.id, subject: subj(o.subject), levels: LEVELS, topic: o.topic, difficulty: o.difficulty ?? 2, q: o.q, options: o.options, answer: o.answer, explain: o.explain };
}

/** A whole number between lo and hi (inclusive), from the round's seeded random. */
export const between = (rnd: () => number, lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
/** Picks one of a list. */
export const pick = <T,>(rnd: () => number, xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
export const money = (n: number) => {
  const v = Math.round(Math.abs(n) * 100) / 100;
  const t = Number.isInteger(v) ? v.toLocaleString("en-GB") : v.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n < 0 ? "−" : ""}$${t}`;
};

/** Four distinct numeric options around the right answer, shuffled; returns options and the right index. */
export function numberOptions(rnd: () => number, right: number, spread: number[], show: (n: number) => string = (n) => fmt(n)) {
  const set = new Set<string>([show(right)]);
  for (const d of shuffle(spread, rnd)) {
    if (set.size >= 4) break;
    const v = show(right + d);
    if (!set.has(v)) set.add(v);
  }
  let k = 2;
  while (set.size < 4) set.add(show(right + k++ * (spread[0] || 1)));
  const options = shuffle([...set], rnd);
  return { options, answer: options.indexOf(show(right)) };
}

// ───────────── Tap to order ─────────────

/** Steps shown shuffled; tap them in order to build the sequence. Tap a placed step to take it back. */
export function OrderPuzzle({
  steps,
  rnd,
  onSubmit,
  disabled,
  reveal,
  link = "→",
}: {
  steps: string[];
  rnd: () => number;
  onSubmit: (answer: string, el: HTMLElement) => void;
  disabled?: boolean;
  /** After checking: the right order, to colour each placed step. */
  reveal?: string[] | null;
  link?: string;
}) {
  const [pool] = useState(() => {
    let s = shuffle(steps, rnd);
    // Never start already solved.
    if (s.join("|") === steps.join("|") && steps.length > 1) s = [...s.slice(1), s[0]];
    return s;
  });
  const [placed, setPlaced] = useState<string[]>([]);
  const left = pool.filter((s) => !placed.includes(s));
  const full = placed.length === steps.length;

  return (
    <div className="space-y-4">
      <ol className="space-y-2" aria-label="Your order">
        {steps.map((_, n) => {
          const s = placed[n];
          const ok = reveal && s ? reveal[n] === s : null;
          return (
            <li key={n} className="flex items-center gap-2">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-bg font-display text-sm text-muted tabular-nums">{n + 1}</span>
              {s ? (
                <button
                  type="button"
                  disabled={disabled || Boolean(reveal)}
                  onClick={() => setPlaced((p) => p.filter((x) => x !== s))}
                  data-state={ok == null ? "" : ok ? "right" : "wrong"}
                  className="arena-choice arena-place flex min-h-12 flex-1 items-center rounded-2xl border-2 border-brand/50 bg-brand/5 px-4 py-2 text-left font-semibold text-ink"
                  aria-label={`Step ${n + 1}: ${s}. Tap to take it back.`}
                >
                  {s}
                </button>
              ) : (
                <span className="flex min-h-12 flex-1 items-center rounded-2xl border-2 border-dashed border-line px-4 text-sm text-muted">{n === placed.length ? "Tap a step below" : ""}</span>
              )}
              {n < steps.length - 1 && <span className="sr-only">{link}</span>}
            </li>
          );
        })}
      </ol>
      {left.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label="Steps to place">
          {left.map((s) => (
            <button key={s} type="button" disabled={disabled} onClick={() => setPlaced((p) => [...p, s])} className="arena-choice rounded-2xl border-2 border-line bg-surface px-4 py-2.5 text-left font-semibold text-ink">
              {s}
            </button>
          ))}
        </div>
      )}
      {reveal && reveal.join("|") !== placed.join("|") && (
        <p className="rounded-2xl bg-mint/15 p-3 text-sm text-ink">
          <strong>Right order:</strong> {reveal.join(` ${link} `)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {placed.length > 0 && !reveal && (
          <button type="button" onClick={() => setPlaced([])} className="arena-btn rounded-full border-2 border-line bg-surface px-5 py-2.5 font-display text-ink">
            Start over
          </button>
        )}
        <button type="button" disabled={!full || disabled || Boolean(reveal)} onClick={(e) => onSubmit(placed.join(" > "), e.currentTarget)} className="arena-btn rounded-full bg-brand px-6 py-2.5 font-display text-lg text-white disabled:opacity-50">
          Check
        </button>
      </div>
    </div>
  );
}

// ───────────── Tap to sort ─────────────

/** Tap a card, then the group it belongs in. Check sends JSON {card: bucket}. */
export function SortPuzzle({
  buckets,
  cards,
  rnd,
  onSubmit,
  reveal,
  disabled,
}: {
  buckets: string[];
  cards: string[];
  rnd: () => number;
  onSubmit: (answer: string, el: HTMLElement) => void;
  /** After checking: each card's right bucket. */
  reveal?: Record<string, number> | null;
  disabled?: boolean;
}) {
  const [order] = useState(() => shuffle(cards, rnd));
  const [where, setWhere] = useState<Record<string, number>>({});
  const [held, setHeld] = useState<string | null>(null);
  const loose = order.filter((c) => where[c] == null);

  const drop = (b: number) => {
    if (!held) return;
    setWhere((w) => ({ ...w, [held]: b }));
    setHeld(loose.find((c) => c !== held) ?? null);
  };

  return (
    <div className="space-y-4">
      <div className="flex min-h-12 flex-wrap gap-2" aria-label="Cards to sort">
        {loose.map((c) => (
          <button
            key={c}
            type="button"
            disabled={disabled || Boolean(reveal)}
            aria-pressed={held === c}
            onClick={() => setHeld(held === c ? null : c)}
            className={`arena-choice rounded-2xl border-2 px-4 py-2.5 text-left font-semibold text-ink ${held === c ? "border-brand bg-brand/10" : "border-line bg-surface"}`}
          >
            {c}
          </button>
        ))}
        {loose.length === 0 && !reveal && <p className="self-center text-sm text-muted">All sorted. Check when you&apos;re happy.</p>}
      </div>
      <div className={`grid gap-2 ${buckets.length > 2 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        {buckets.map((b, n) => (
          <div key={b} className="rounded-3xl border-2 border-line bg-bg/60 p-2">
            <button
              type="button"
              disabled={!held || disabled || Boolean(reveal)}
              onClick={() => drop(n)}
              className={`arena-btn w-full rounded-2xl px-3 py-2 font-display text-ink ${held ? "bg-accent/30" : "bg-surface"}`}
              aria-label={held ? `Put “${held}” in ${b}` : b}
            >
              {b}
            </button>
            <ul className="mt-2 space-y-1.5">
              {order
                .filter((c) => where[c] === n)
                .map((c) => {
                  const state = reveal ? (reveal[c] === n ? "right" : "wrong") : "";
                  return (
                    <li key={c}>
                      <button
                        type="button"
                        disabled={disabled || Boolean(reveal)}
                        onClick={() => setWhere((w) => Object.fromEntries(Object.entries(w).filter(([k]) => k !== c)))}
                        data-state={state}
                        className="arena-choice arena-place w-full rounded-xl border-2 border-line bg-surface px-3 py-1.5 text-left text-sm font-semibold text-ink"
                        aria-label={`${c}, in ${b}. Tap to take it out.`}
                      >
                        {c}
                      </button>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </div>
      <div className="flex justify-end">
        <button type="button" disabled={loose.length > 0 || disabled || Boolean(reveal)} onClick={(e) => onSubmit(JSON.stringify(where), e.currentTarget)} className="arena-btn rounded-full bg-brand px-6 py-2.5 font-display text-lg text-white disabled:opacity-50">
          Check
        </button>
      </div>
    </div>
  );
}

// ───────────── Diagrams ─────────────

const MICRO: Curve[] = ["demand", "supply"];
export const curvesFor = (c: Curve): Curve[] => (MICRO.includes(c) ? MICRO : ["AD", "SRAS", "LRAS"]);

/**
 * A supply-and-demand (or AD/AS) diagram. `moved` draws the chosen curve shifted, with the new
 * equilibrium; `dots` shows candidate equilibrium points to tap.
 */
export function DiagramSvg({
  macro,
  moved,
  highlight,
  dots,
  onDot,
  chosenDot,
  label,
}: {
  macro: boolean;
  moved?: { curve: Curve; shift: Shift } | null;
  highlight?: Curve | null;
  dots?: { price: Move; quantity: Move }[];
  onDot?: (d: { price: Move; quantity: Move }, el: Element) => void;
  chosenDot?: { price: Move; quantity: Move } | null;
  label: string;
}) {
  const d = moved?.shift === "right" ? 34 : moved?.shift === "left" ? -34 : 0;
  const names = macro ? { down: "AD", up: "SRAS", v: "LRAS", x: "Real GDP", y: "Price level" } : { down: "D", up: "S", v: "", x: "Quantity", y: "Price" };
  const down = macro ? "AD" : "demand";
  const up = macro ? "SRAS" : "supply";
  const color = (c: Curve) => (highlight === c ? "var(--color-brand)" : "var(--color-ink)");
  const at = (m: Move, base: number, step: number) => (m === "up" ? base - step : m === "down" ? base + step : base);
  const atQ = (m: Move, base: number, step: number) => (m === "up" ? base + step : m === "down" ? base - step : base);

  return (
    <svg viewBox="0 0 260 200" className="w-full max-w-md" role="img" aria-label={label}>
      <path d="M30 10v160h220" stroke="var(--color-ink)" strokeWidth="2" fill="none" />
      <text x="34" y="14" fontSize="10" fill="var(--color-muted)">
        {names.y}
      </text>
      <text x="246" y="186" fontSize="10" textAnchor="end" fill="var(--color-muted)">
        {names.x}
      </text>
      {/* original curves */}
      <path d="M50 30 L210 150" stroke={color(down as Curve)} strokeWidth="3" fill="none" opacity={moved?.curve === down ? 0.3 : 1} />
      <text x="212" y="160" fontSize="11" fontWeight="700" fill={color(down as Curve)}>
        {names.down}
      </text>
      <path d="M50 150 L210 30" stroke={color(up as Curve)} strokeWidth="3" fill="none" opacity={moved?.curve === up ? 0.3 : 1} />
      <text x="212" y="30" fontSize="11" fontWeight="700" fill={color(up as Curve)}>
        {names.up}
      </text>
      {macro && (
        <>
          <path d="M130 20 V170" stroke={color("LRAS")} strokeWidth="3" opacity={moved?.curve === "LRAS" ? 0.3 : 1} />
          <text x="133" y="22" fontSize="10" fontWeight="700" fill={color("LRAS")}>
            {names.v}
          </text>
        </>
      )}
      {/* shifted curve */}
      {moved && (
        <g className="arena-curve-shift" style={{ transform: `translateX(${d}px)` }}>
          {moved.curve === down && <path d="M50 30 L210 150" stroke="var(--color-brand)" strokeWidth="3" fill="none" strokeDasharray="0" />}
          {moved.curve === up && <path d="M50 150 L210 30" stroke="var(--color-brand)" strokeWidth="3" fill="none" />}
          {moved.curve === "LRAS" && <path d="M130 20 V170" stroke="var(--color-brand)" strokeWidth="3" />}
        </g>
      )}
      {/* original equilibrium */}
      <circle cx="130" cy="90" r="4" fill="var(--color-ink)" />
      <path d="M30 90H130V170" stroke="var(--color-muted)" strokeDasharray="3 3" fill="none" />
      {dots?.map((p) => {
        const cx = atQ(p.quantity, 130, 26);
        const cy = at(p.price, 90, 20);
        const chosen = chosenDot && chosenDot.price === p.price && chosenDot.quantity === p.quantity;
        return (
          <g key={`${p.price}-${p.quantity}`}>
            <circle
              cx={cx}
              cy={cy}
              r="11"
              fill={chosen ? "var(--color-brand)" : "var(--color-surface)"}
              stroke="var(--color-brand)"
              strokeWidth="2"
              className="arena-dot cursor-pointer"
              tabIndex={0}
              role="button"
              aria-label={`New equilibrium: price ${p.price === "same" ? "unchanged" : p.price}, quantity ${p.quantity === "same" ? "unchanged" : p.quantity}`}
              onClick={(e) => onDot?.(p, e.currentTarget)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onDot?.(p, e.currentTarget))}
            />
          </g>
        );
      })}
    </svg>
  );
}

// ───────────── Meters ─────────────

/** A labelled bar for simulations: value between min and max; `good` says which end is good. */
export function Meter({ label, value, min, max, good = "high", show }: { label: string; value: number; min: number; max: number; good?: "high" | "low"; show?: (v: number) => string }) {
  const f = Math.max(0, Math.min(1, (value - min) / (max - min || 1)));
  const ok = good === "high" ? f >= 0.5 : f <= 0.5;
  return (
    <div>
      <p className="flex justify-between text-sm">
        <span className="font-semibold text-ink">{label}</span>
        <span className="tabular-nums text-muted">{show ? show(value) : fmt(value)}</span>
      </p>
      <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-line/70" aria-hidden>
        <div className={`arena-meter h-full rounded-full ${ok ? "bg-mint" : "bg-coral"}`} style={{ transform: `scaleX(${Math.max(0.03, f)})` }} />
      </div>
    </div>
  );
}

/** Where to show a simulation's feedback after each decision. */
export function Feedback({ text, good }: { text: string; good: boolean }) {
  return (
    <p className={`arena-unfold rounded-2xl p-3 text-sm text-pretty text-ink ${good ? "bg-mint/15" : "bg-coral/10"}`} role="status">
      {text}
    </p>
  );
}
