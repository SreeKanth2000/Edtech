"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import type { GameProps } from "../engine/types";

/**
 * Every playable game, each in its own chunk so a cabinet only downloads the game you open.
 * Keep in step with PLAYABLE in src/lib/arena/playable.ts.
 */
const loading = () => <div className="arena-panel skeleton h-72" aria-label="Loading the game" />;
const load = (f: () => Promise<{ default: ComponentType<GameProps> }>) => dynamic(f, { ssr: false, loading });

export const GAME_COMPONENTS: Record<string, ComponentType<GameProps>> = {
  "speed-round": load(() => import("./speed-round")),
  "daily-challenge": load(() => import("./quiz-run")),
};
