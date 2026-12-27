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
  "survival": load(() => import("./survival")),
  "tf-blitz": load(() => import("./tf-blitz")),
  "flashcard-match": load(() => import("./flashcard-match")),
  "memory-flip": load(() => import("./memory-flip")),
  "odd-one-out": load(() => import("./odd-one-out")),
  "fill-the-gap": load(() => import("./fill-the-gap")),
  "word-scramble": load(() => import("./word-scramble")),
  "term-hangman": load(() => import("./term-hangman")),
  "word-search": load(() => import("./word-search")),
  "crossword": load(() => import("./crossword")),
  "definition-bingo": load(() => import("./definition-bingo")),
  "tug-of-war": load(() => import("./tug-of-war")),
  "buzzer-battle": load(() => import("./buzzer-battle")),
  "quiz-board": load(() => import("./quiz-board")),
  "connect-four": load(() => import("./connect-four")),
  "spin-the-wheel": load(() => import("./spin-the-wheel")),
  "answer-auction": load(() => import("./answer-auction")),
};
