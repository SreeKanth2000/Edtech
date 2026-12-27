"use client";

import type { GameProps } from "../engine/types";
import { Drill } from "./drill";
import { ratio } from "./sums";
import { useRound } from "../engine/store";

/** Each right ratio boosts the car one stretch round the track; a full lap earns a bonus. */
export default function RatioRacer(p: GameProps) {
  const correct = useRound(p.round, (s) => s.correct);
  const lap = Math.floor(correct / 8);
  const along = (correct % 8) / 8;
  return (
    <Drill
      p={p}
      seconds={120}
      bonusTime={3}
      make={ratio}
      scene={({ last }) => (
        <div className="arena-panel px-5 py-4">
          <p className="mb-2 flex justify-between text-sm font-semibold text-muted tabular-nums">
            <span>Lap {lap + 1}</span>
            <span>{correct} boosts</span>
          </p>
          <div className="relative h-10 rounded-full bg-bg ring-2 ring-line" role="img" aria-label={`The car is ${Math.round(along * 100)}% round lap ${lap + 1}`}>
            <div className="absolute inset-y-0 right-3 w-1.5 rounded bg-ink/70" />
            <div className="absolute inset-y-0 right-16 left-2">
              <div className="arena-racer flex h-full w-full items-center" style={{ transform: `translateX(${along * 100}%)` }}>
              <svg viewBox="0 0 40 20" className={`h-7 w-14 ${last === false ? "arena-wobble" : ""}`}>
                <path d="M4 14 L8 7 H26 L34 12 H38 V16 H4 Z" fill="var(--color-coral)" stroke="var(--color-ink)" strokeWidth="1.5" strokeLinejoin="round" />
                <circle cx="12" cy="16" r="3.2" fill="var(--color-ink)" />
                <circle cx="30" cy="16" r="3.2" fill="var(--color-ink)" />
              </svg>
              </div>
            </div>
          </div>
        </div>
      )}
    />
  );
}
