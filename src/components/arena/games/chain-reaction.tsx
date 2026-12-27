"use client";

import { OrderGame } from "./order-game";
import type { GameProps } from "../engine/types";

/** Cause to effect: order the chain of events and set off the reaction. */
export default function ChainReaction(p: GameProps) {
  return <OrderGame p={p} seconds={180} title="Chain reaction" link="leads to" cheer="Chain reaction!" />;
}
