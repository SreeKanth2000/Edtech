"use client";

import { useState } from "react";
import { shuffle, type Item } from "@/lib/arena/content";
import type { GameProps } from "../engine/types";

/**
 * A deck of items dealt one at a time. When it runs out it reshuffles, so timed games never run dry;
 * `done` says the whole deck has been seen once (for games that end there).
 */
export function useDeck(p: Pick<GameProps, "rnd">, make: () => Item[]) {
  const [state, setState] = useState(() => ({ order: make(), i: 0, laps: 0 }));
  const current = state.order[state.i] ?? null;
  return {
    current,
    key: `${state.laps}-${state.i}`,
    index: state.i + state.laps * state.order.length,
    done: state.laps > 0,
    size: state.order.length,
    next() {
      setState((s) => (s.i + 1 < s.order.length ? { ...s, i: s.i + 1 } : { order: shuffle(s.order, p.rnd), i: 0, laps: s.laps + 1 }));
    },
  };
}
