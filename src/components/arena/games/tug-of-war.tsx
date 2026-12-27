"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { adaptTo } from "@/lib/arena/content";
import { Choices, Prompt } from "../engine/question";
import { answer, type GameProps } from "../engine/types";
import { rival } from "./h2h";
import { useDeck } from "./use-deck";

const WIN = 5;

/**
 * A rope with a flag in the middle. Answer right before the rival does and the flag moves your way;
 * a wrong answer, or being too slow while the rival gets it, pulls it back. Five pulls wins.
 */
export default function TugOfWar(p: GameProps) {
  const deck = useDeck(p, () => adaptTo(["mcq", "tf"], p.items, p.rnd));
  const bot = useMemo(() => rival(p.rnd), [p.rnd]);
  const [pos, setPos] = useState(0);
  const [reveal, setReveal] = useState<{ right: string; picked: string } | null>(null);
  const [beaten, setBeaten] = useState(false);
  const locked = useRef(false);
  useEffect(() => p.round.setup({ seconds: 120 }), [p.round]);

  const pull = (d: number) =>
    setPos((x) => {
      const n = Math.max(-WIN, Math.min(WIN, x + d));
      if (n >= WIN) setTimeout(() => p.round.finish({ won: true }), 500);
      if (n <= -WIN) setTimeout(() => p.round.finish({ won: false }), 500);
      return n;
    });

  // Live with a friend: their right answers pull the rope (no bot).
  const versus = p.versus;
  useEffect(() => {
    if (!versus) return;
    return versus.onRight(() => pull(-1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versus]);

  const item = deck.current;
  // The rival's go on this question.
  useEffect(() => {
    locked.current = false;
    if (versus) return;
    const timer = setTimeout(() => {
      if (locked.current) return;
      locked.current = true;
      if (bot.knows(item)) {
        setBeaten(true);
        pull(-1);
      }
      setTimeout(() => {
        setBeaten(false);
        deck.next();
      }, 650);
    }, bot.thinks(2200, 6000));
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck.key]);

  if (!item) return null;
  const pick = async (a: string, el: HTMLElement) => {
    if (locked.current) return;
    locked.current = true;
    const v = await answer(p, item, a, el, { loseLife: false, base: 120 });
    pull(v.correct ? 1 : -1);
    setReveal({ right: v.right, picked: a });
    setTimeout(() => {
      setReveal(null);
      deck.next();
    }, v.correct ? 320 : 750);
  };

  return (
    <div className="space-y-4">
      <div className="arena-panel overflow-hidden p-4">
        <svg viewBox="-110 0 220 60" className="w-full" role="img" aria-label={`Rope: ${pos > 0 ? `${pos} towards you` : pos < 0 ? `${-pos} towards your rival` : "level"}`}>
          <rect x="-110" y="0" width="22" height="60" rx="6" fill="var(--color-brand)" opacity=".15" />
          <rect x="88" y="0" width="22" height="60" rx="6" fill="var(--color-coral)" opacity=".18" />
          <text x="-99" y="34" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--color-brand-strong)">YOU</text>
          <text x="99" y="34" textAnchor="middle" fontSize={versus ? 6.5 : 8} fontWeight="700" fill="var(--color-ink)">{versus ? "FRIEND" : "RIVAL"}</text>
          <path d="M-86 32 C -40 36, 40 28, 86 32" stroke="#a37b45" strokeWidth="4" fill="none" strokeLinecap="round" />
          {[-80, -64, -48, -32, -16, 0, 16, 32, 48, 64, 80].map((x) => (
            <path key={x} d={`M${x} 26v12`} stroke={x === 0 ? "var(--color-ink)" : "var(--color-line)"} strokeWidth={x === 0 ? 1.5 : 1} />
          ))}
          <g className="arena-tug-flag" style={{ transform: `translateX(${-pos * 16}px)` }}>
            <path d="M0 10v26" stroke="var(--color-ink)" strokeWidth="2" />
            <path d="M0 10l14 5-14 5z" fill="var(--color-accent)" stroke="var(--color-ink)" strokeWidth="1" />
          </g>
        </svg>
        <p className="mt-1 text-center text-sm text-muted">{beaten ? "Your rival got there first!" : versus ? `Every right answer pulls your way; ${versus.name}'s pull theirs. Five pulls wins.` : "Answer before your rival does. Five pulls wins."}</p>
      </div>
      <div key={deck.key} className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
        <Prompt item={item} />
        <Choices key={deck.key} item={item} rnd={p.rnd} onPick={pick} reveal={reveal} disabled={beaten} />
      </div>
    </div>
  );
}
