"use client";

import { useEffect, useState } from "react";
import { adaptTo } from "@/lib/arena/content";
import { Choices, Prompt } from "../engine/question";
import { answer, type GameProps } from "../engine/types";

/**
 * The end-of-unit boss: mixed questions, hardest last. Right answers hit the boss (harder
 * questions hit harder); wrong answers cost a life. Empty the boss's bar to win the unit crown.
 */
const HP = 12;

export default function BossBattle(p: GameProps) {
  const [deck] = useState(() => adaptTo(["mcq", "tf", "gap", "numeric"], p.items, p.rnd).sort((a, b) => a.difficulty - b.difficulty).slice(0, 24));
  const [i, setI] = useState(0);
  const [hp, setHp] = useState(HP);
  const [hit, setHit] = useState<"boss" | "you" | null>(null);
  const [reveal, setReveal] = useState<{ right: string; picked: string } | null>(null);
  useEffect(() => p.round.setup({ lives: 3 }), [p.round]);
  const item = deck[i];
  if (!item) return null;

  const pick = async (a: string, el: HTMLElement) => {
    const v = await answer(p, item, a, el, { base: 120 + item.difficulty * 40 });
    setReveal({ right: v.right, picked: a });
    const left = v.correct ? Math.max(0, hp - item.difficulty) : hp;
    setHp(left);
    setHit(v.correct ? "boss" : "you");
    setTimeout(
      () => {
        setReveal(null);
        setHit(null);
        if (p.round.s.phase !== "play") return;
        if (left === 0) {
          p.round.bonus(500);
          p.round.finish({ won: true });
        } else if (i + 1 >= deck.length) p.round.finish({ won: false });
        else setI(i + 1);
      },
      v.correct ? 600 : 1200,
    );
  };

  const share = hp / HP;
  return (
    <div className="space-y-4">
      <div className="arena-panel flex items-center gap-4 px-5 py-4">
        <svg viewBox="0 0 64 64" className={`h-16 w-16 shrink-0 ${hit === "boss" ? "arena-wobble" : ""}`} role="img" aria-label="The unit boss">
          <path d="M8 52 L14 18 L24 28 L32 8 L40 28 L50 18 L56 52 Z" fill="var(--color-coral)" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" />
          <path d="M8 52 L32 40 L56 52" fill="none" stroke="var(--color-ink)" strokeWidth="1.5" strokeLinejoin="round" opacity="0.5" />
          <circle cx="24" cy="40" r="3" fill="var(--color-ink)" />
          <circle cx="40" cy="40" r="3" fill="var(--color-ink)" />
        </svg>
        <div className="flex-1">
          <p className="flex justify-between text-sm font-semibold text-ink">
            <span>The unit boss</span>
            <span className="tabular-nums text-muted">
              {hp} of {HP} health
            </span>
          </p>
          <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-line/70" role="progressbar" aria-valuemin={0} aria-valuemax={HP} aria-valuenow={hp} aria-label="Boss health">
            <div className="arena-meter h-full origin-left rounded-full bg-coral" style={{ transform: `scaleX(${Math.max(0.001, share)})` }} />
          </div>
          <p className="mt-1.5 text-xs text-muted">Harder questions hit harder: warm-up 1, core 2, stretch 3.</p>
        </div>
      </div>
      <div key={item.id} className={`arena-panel arena-unfold space-y-5 p-5 sm:p-7 ${hit === "you" ? "arena-ripple" : ""}`}>
        <p className="flex justify-between text-sm font-semibold text-muted tabular-nums">
          <span>Attack {i + 1}</span>
          <span>{["", "Warm-up", "Core", "Stretch"][item.difficulty]}</span>
        </p>
        <Prompt item={item} />
        <Choices item={item} rnd={p.rnd} onPick={pick} reveal={reveal} disabled={Boolean(reveal)} />
      </div>
    </div>
  );
}
