"use client";

import type { GameProps } from "../engine/types";
import { SliderMarket } from "./slider-market";

/** Five markets, each with a unit cost: find the profit-maximising price. */
export default function PricingGame(p: GameProps) {
  return <SliderMarket p={p} mode="profit" />;
}
