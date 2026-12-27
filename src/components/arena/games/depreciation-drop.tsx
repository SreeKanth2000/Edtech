"use client";

import type { GameProps } from "../engine/types";
import { Drill } from "./drill";
import { depreciation } from "./sums";

/** Straight line and reducing balance, generated fresh: annual charge and net book value. */
export default function DepreciationDrop(p: GameProps) {
  return (
    <Drill
      p={p}
      seconds={120}
      bonusTime={4}
      make={depreciation}
      scene={({ n }) => (
        <div className="arena-panel flex items-end justify-center gap-2 px-5 pt-4 pb-3" aria-hidden>
          {[1, 0.8, 0.64, 0.51, 0.41, 0.33].map((h, i) => (
            <div key={i} className={`arena-meter w-8 origin-bottom rounded-t-lg ${i <= n % 6 ? "bg-brand" : "bg-line"}`} style={{ height: 56, transform: `scaleY(${h})` }} />
          ))}
        </div>
      )}
    />
  );
}
