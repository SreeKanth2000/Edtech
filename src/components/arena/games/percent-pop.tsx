"use client";

import type { GameProps } from "../engine/types";
import { Drill } from "./drill";
import { percent } from "./sums";

/** Percentage change, new prices, margins and compound growth. Quick, and every right pop adds time. */
export default function PercentPop(p: GameProps) {
  return <Drill p={p} seconds={60} bonusTime={3} make={percent(p.subject)} />;
}
