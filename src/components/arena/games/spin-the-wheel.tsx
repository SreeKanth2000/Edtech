"use client";

import { useEffect, useRef, useState } from "react";
import { adaptTo } from "@/lib/arena/content";
import { sfx } from "../engine/sound";
import { Choices, Prompt } from "../engine/question";
import { answer, type GameProps } from "../engine/types";
import { useDeck } from "./use-deck";

const SEGMENTS = [
  { label: "100", value: 100 },
  { label: "300", value: 300 },
  { label: "Double", value: 0, double: true },
  { label: "200", value: 200 },
  { label: "500", value: 500 },
  { label: "Skip", value: 0, skip: true },
  { label: "150", value: 150 },
  { label: "400", value: 400 },
] as const;
const SPINS = 8;
const COLORS = ["#2f80ff", "#ffc83d", "#3dd6a3", "#ff6b5e"];
const SLICE = 360 / SEGMENTS.length;

/** Spin for the stakes, then answer for them. Double doubles the next prize; Skip loses the spin. */
export default function SpinTheWheel(p: GameProps) {
  const deck = useDeck(p, () => adaptTo(["mcq", "tf", "gap"], p.items, p.rnd));
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [prize, setPrize] = useState<number | null>(null);
  const [double, setDouble] = useState(false);
  const [note, setNote] = useState("Spin the wheel to set your prize.");
  const [reveal, setReveal] = useState<{ right: string; picked: string } | null>(null);
  const spins = useRef(0);
  const [left, setLeft] = useState(SPINS);
  useEffect(() => p.round.setup({}), [p.round]);

  const used = () => {
    spins.current++;
    setLeft(SPINS - spins.current);
    if (spins.current >= SPINS) setTimeout(() => p.round.finish(), 700);
  };

  const spin = () => {
    if (spinning || prize !== null || spins.current >= SPINS) return;
    const i = Math.floor(p.rnd() * SEGMENTS.length);
    // Land segment i under the pointer at the top, after a few full turns.
    const target = angle + 1440 + (360 - (angle % 360)) - (i * SLICE + SLICE / 2);
    setAngle(target);
    setSpinning(true);
    sfx("whoosh");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => {
      setSpinning(false);
      const s = SEGMENTS[i];
      if ("skip" in s) {
        setNote("Skip! That spin is gone.");
        used();
      } else if ("double" in s) {
        setDouble(true);
        setNote("Double! Your next prize counts twice. Spin again.");
        used();
      } else {
        const v = double ? s.value * 2 : s.value;
        setDouble(false);
        setPrize(v);
        setNote(`Answer for ${v}.`);
      }
    }, reduce ? 150 : 2600);
  };

  const item = deck.current;
  const pick = async (a: string, el: HTMLElement) => {
    if (!item || prize === null || reveal) return;
    const v = await answer(p, item, a, el, { loseLife: false, base: prize });
    setReveal({ right: v.right, picked: a });
    setTimeout(() => {
      setReveal(null);
      setNote(v.correct ? `+${prize}! Spin again.` : "Not this time. Spin again.");
      setPrize(null);
      deck.next();
      used();
    }, v.correct ? 450 : 900);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_1fr] lg:items-start">
      <div className="arena-panel flex flex-col items-center gap-3 p-4">
        <div className="relative w-full max-w-72">
          <svg viewBox="-100 -100 200 200" className="arena-wheel w-full" style={{ transform: `rotate(${angle}deg)` }} aria-hidden="true">
            {SEGMENTS.map((s, i) => {
              const a0 = ((i * SLICE - 90) * Math.PI) / 180;
              const a1 = (((i + 1) * SLICE - 90) * Math.PI) / 180;
              const mid = (((i + 0.5) * SLICE - 90) * Math.PI) / 180;
              return (
                <g key={s.label}>
                  <path d={`M0 0 L${96 * Math.cos(a0)} ${96 * Math.sin(a0)} A96 96 0 0 1 ${96 * Math.cos(a1)} ${96 * Math.sin(a1)} Z`} fill={COLORS[i % 4]} stroke="#fff" strokeWidth="2" />
                  <text x={62 * Math.cos(mid)} y={62 * Math.sin(mid)} transform={`rotate(${(i + 0.5) * SLICE} ${62 * Math.cos(mid)} ${62 * Math.sin(mid)})`} textAnchor="middle" dominantBaseline="middle" fontSize="12" fontWeight="700" fill={i % 4 === 1 ? "#1b2340" : "#fff"}>
                    {s.label}
                  </text>
                </g>
              );
            })}
            <circle r="14" fill="#fff" stroke="#1b2340" strokeWidth="2" />
          </svg>
          <svg viewBox="0 0 24 20" className="absolute top-[-6px] left-1/2 w-7 -translate-x-1/2" aria-hidden="true">
            <path d="M2 2h20L12 18z" fill="#1b2340" />
          </svg>
        </div>
        <button type="button" onClick={spin} disabled={spinning || prize !== null || left <= 0} className="arena-btn rounded-full bg-brand px-8 py-3 font-display text-xl text-white disabled:opacity-50">
          {spinning ? "Spinning…" : "Spin"}
        </button>
        <p className="text-sm text-muted">
          {left} spin{left === 1 ? "" : "s"} left{double ? " · Double is on" : ""}
        </p>
      </div>
      <div className="arena-panel space-y-5 p-5 sm:p-7" aria-live="polite">
        <p className="font-display text-xl text-ink">{note}</p>
        {prize !== null && item && (
          <div key={deck.key} className="arena-unfold space-y-5">
            <Prompt item={item} />
            <Choices key={deck.key} item={item} rnd={p.rnd} onPick={pick} reveal={reveal} />
          </div>
        )}
      </div>
    </div>
  );
}
