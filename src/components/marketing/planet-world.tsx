"use client";

import { useRef } from "react";
import { PlanetStage } from "./planet/planet-stage";

/**
 * Wraps the hero and the scroll journey: the 3D planet sits fixed behind them,
 * renders only while this wrapper is on screen, and receives pointer events
 * from anywhere inside it (so the cursor reaches bubbles even over the text).
 * The children are server-rendered and appear before any 3D code loads.
 */
export function PlanetWorld({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} className={`relative isolate ${className}`}>
      <PlanetStage watch={ref} eventSource={ref} />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
