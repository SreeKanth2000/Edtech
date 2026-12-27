"use client";

import type { Item } from "@/lib/arena/content";

/**
 * The rival in solo head-to-head play. It never sees answers: it "knows" an item with a chance that
 * falls with difficulty and takes a human-ish time to answer. Seeded, so a round replays the same.
 */
export function rival(rnd: () => number, skill = 0.68) {
  return {
    /** Does the rival get this one right? */
    knows: (item: Item | null) => rnd() < Math.max(0.35, skill - ((item?.difficulty ?? 2) - 2) * 0.1),
    /** Milliseconds the rival takes to answer. */
    thinks: (min = 1800, max = 5200) => Math.round(min + rnd() * (max - min)),
  };
}

/** You vs rival, with points. */
export function Scoreline({ you, them, youLabel = "You", themLabel = "Rival bot", turn }: { you: number; them: number; youLabel?: string; themLabel?: string; turn?: "you" | "them" | null }) {
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center" aria-live="polite">
      <div data-on={turn === "you"} className="rounded-2xl bg-brand/10 px-3 py-2 transition-[box-shadow] duration-[var(--dur-ui)] data-[on=true]:shadow-[0_0_0_3px_var(--color-brand)]">
        <p className="text-xs font-semibold text-muted">{youLabel}</p>
        <p className="font-display text-2xl tabular-nums text-brand-strong">{you}</p>
      </div>
      <span className="font-display text-lg text-muted">vs</span>
      <div data-on={turn === "them"} className="rounded-2xl bg-coral/12 px-3 py-2 transition-[box-shadow] duration-[var(--dur-ui)] data-[on=true]:shadow-[0_0_0_3px_var(--color-coral)]">
        <p className="text-xs font-semibold text-muted">{themLabel}</p>
        <p className="font-display text-2xl tabular-nums text-ink">{them}</p>
      </div>
    </div>
  );
}
