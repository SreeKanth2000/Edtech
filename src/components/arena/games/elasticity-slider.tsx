"use client";

import type { GameProps } from "../engine/types";
import { SliderMarket } from "./slider-market";

/** Slide the price, read demand, and find where revenue peaks (PED = 1). */
export default function ElasticitySlider(p: GameProps) {
  return <SliderMarket p={p} mode="revenue" />;
}
