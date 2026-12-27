"use client";

import type { GameProps } from "../engine/types";
import { Drill } from "./drill";
import { exchange } from "./sums";

/** Conversions, then the effects of a stronger or weaker currency. */
export default function ExchangeExpress(p: GameProps) {
  return <Drill p={p} seconds={90} bonusTime={3} make={exchange} />;
}
