"use client";

import type { GameProps } from "../engine/types";
import { Drill } from "./drill";
import { breakEven } from "./sums";

/** Fresh break-even sums every round: output, contribution and margin of safety. Right answers add time. */
export default function BreakEvenChallenge(p: GameProps) {
  return <Drill p={p} seconds={90} bonusTime={4} make={breakEven} />;
}
