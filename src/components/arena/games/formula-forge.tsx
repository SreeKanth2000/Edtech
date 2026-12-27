"use client";

import { OrderGame } from "./order-game";
import type { GameProps } from "../engine/types";

/** Build each formula from its parts, in order. */
export default function FormulaForge(p: GameProps) {
  return <OrderGame p={p} seconds={150} title="Formula" link="·" cheer="Forged. That formula holds." count={6} />;
}
