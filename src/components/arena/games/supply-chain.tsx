"use client";

import { OrderGame } from "./order-game";
import type { GameProps } from "../engine/types";

/** From raw material to customer: put each process in order. */
export default function SupplyChain(p: GameProps) {
  return <OrderGame p={p} seconds={180} title="Supply chain" link="→" cheer="Every link connects." />;
}
