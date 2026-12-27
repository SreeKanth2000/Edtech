"use client";

import { useSyncExternalStore } from "react";
import type { Item } from "@/lib/arena/content";
import { burst, shake } from "./fx";
import { sfx } from "./sound";

/**
 * One round's state: score, lives, combo, clock and what was answered. Every game drives the same
 * store, so the in-game HUD, the effects and the results screen behave identically everywhere.
 */
export type Phase = "intro" | "play" | "paused" | "done";

export type RoundState = {
  phase: Phase;
  score: number;
  lives: number | null;
  maxLives: number | null;
  combo: number;
  bestCombo: number;
  correct: number;
  total: number;
  /** Milliseconds left on a countdown, or null when the round has no clock. */
  left: number | null;
  limit: number | null;
  startedAt: number;
  playedMs: number;
  won: boolean | null;
  /** Things to show on the results screen: what the right answer was. */
  missed: { item: Item; right: string }[];
  topics: Record<string, [number, number]>;
};

export type Setup = { lives?: number; seconds?: number };

const blank = (): RoundState => ({
  phase: "intro",
  score: 0,
  lives: null,
  maxLives: null,
  combo: 0,
  bestCombo: 0,
  correct: 0,
  total: 0,
  left: null,
  limit: null,
  startedAt: 0,
  playedMs: 0,
  won: null,
  missed: [],
  topics: {},
});

/** Combo multiplier: ×1, then ×2 from 3 in a row, ×3 from 6, ×4 from 10. */
export const multiplier = (combo: number) => (combo >= 10 ? 4 : combo >= 6 ? 3 : combo >= 3 ? 2 : 1);

export class Round {
  s: RoundState = blank();
  private listeners = new Set<() => void>();
  private tick: ReturnType<typeof setInterval> | null = null;
  private last = 0;
  private setupOpts: Setup = {};
  private onDone: ((s: RoundState) => void) | null = null;
  /** Sets what happens when the round ends (saving, the results screen). */
  whenDone(fn: ((s: RoundState) => void) | null) {
    this.onDone = fn;
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  get = () => this.s;
  private set(p: Partial<RoundState>) {
    this.s = { ...this.s, ...p };
    this.listeners.forEach((l) => l());
  }

  /** Called once by a game before play: lives and/or a countdown. */
  setup(o: Setup) {
    this.setupOpts = o;
    this.set({
      lives: o.lives ?? null,
      maxLives: o.lives ?? null,
      left: o.seconds ? o.seconds * 1000 : null,
      limit: o.seconds ? o.seconds * 1000 : null,
    });
  }

  start() {
    this.s = { ...blank(), lives: this.setupOpts.lives ?? null, maxLives: this.setupOpts.lives ?? null };
    if (this.setupOpts.seconds) this.s.left = this.s.limit = this.setupOpts.seconds * 1000;
    this.set({ phase: "play", startedAt: Date.now() });
    this.run();
  }

  private run() {
    this.stopClock();
    this.last = performance.now();
    this.tick = setInterval(() => {
      const now = performance.now();
      const dt = now - this.last;
      this.last = now;
      const p: Partial<RoundState> = { playedMs: this.s.playedMs + dt };
      if (this.s.left != null) {
        const left = Math.max(0, this.s.left - dt);
        if (left <= 5000 && Math.ceil(left / 1000) !== Math.ceil(this.s.left / 1000) && left > 0) sfx("tick");
        p.left = left;
        this.set(p);
        if (left === 0) this.finish();
        return;
      }
      this.set(p);
    }, 100);
  }
  private stopClock() {
    if (this.tick) clearInterval(this.tick);
    this.tick = null;
  }

  pause() {
    if (this.s.phase !== "play") return;
    this.stopClock();
    this.set({ phase: "paused" });
  }
  resume() {
    if (this.s.phase !== "paused") return;
    this.set({ phase: "play" });
    this.run();
  }

  /** A live game with a friend: the game's own clock shows the time left on the shared clock. */
  matchClock(ms: number) {
    if (this.s.left == null || !(ms > 0)) return;
    this.set({ left: ms, limit: Math.max(ms, this.s.limit ?? ms) });
  }

  /** Adds or removes time (e.g. +1 s for a right swipe). */
  addTime(ms: number) {
    if (this.s.left == null) return;
    this.set({ left: Math.max(0, Math.min((this.s.limit ?? 0) * 2, this.s.left + ms)) });
  }

  private tally(item: Item | null, ok: boolean) {
    if (!item) return this.s.topics;
    const [c, n] = this.s.topics[item.topic] ?? [0, 0];
    return { ...this.s.topics, [item.topic]: [c + (ok ? 1 : 0), n + 1] as [number, number] };
  }

  /** A right answer: points × combo multiplier, a burst at the element, a chime. Returns the points scored. */
  right(item: Item | null, el?: Element | null, base = 100) {
    if (this.s.phase !== "play") return 0;
    const combo = this.s.combo + 1;
    const pts = Math.round(base * multiplier(combo));
    this.set({
      score: this.s.score + pts,
      combo,
      bestCombo: Math.max(this.s.bestCombo, combo),
      correct: this.s.correct + 1,
      total: this.s.total + 1,
      topics: this.tally(item, true),
    });
    burst(el, Math.min(3, 1 + Math.floor(combo / 3) * 0.5));
    sfx(combo >= 3 && combo % 3 === 0 ? "combo" : "right", combo);
    return pts;
  }

  /** A wrong answer: combo resets, a shake, maybe a life lost. */
  wrong(item: Item | null, el?: Element | null, right?: string, loseLife = true) {
    if (this.s.phase !== "play") return;
    const missed = item && right != null && !this.s.missed.some((m) => m.item.id === item.id) ? [...this.s.missed, { item, right }] : this.s.missed;
    const lives = this.s.lives != null && loseLife ? Math.max(0, this.s.lives - 1) : this.s.lives;
    this.set({ combo: 0, total: this.s.total + 1, missed, lives, topics: this.tally(item, false) });
    shake(el);
    sfx("wrong");
    if (lives === 0) this.finish({ won: false });
  }

  /** Points without an answer (bonuses, steals, rent). Negative takes points away. */
  bonus(points: number) {
    this.set({ score: Math.max(0, this.s.score + Math.round(points)) });
  }

  finish(o: { won?: boolean } = {}) {
    if (this.s.phase === "done") return;
    this.stopClock();
    this.set({ phase: "done", won: o.won ?? this.s.won ?? null });
    sfx(o.won === false ? "lose" : "win");
    this.onDone?.(this.s);
  }

  dispose() {
    this.stopClock();
  }
}

export function useRound<T>(r: Round, pick: (s: RoundState) => T): T {
  return useSyncExternalStore(r.subscribe, () => pick(r.get()), () => pick(r.get()));
}
