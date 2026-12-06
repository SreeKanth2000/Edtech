"use client";

import { MarketingButton } from "./button";
import { Reveal, SplitHeading } from "./reveal";

/**
 * Final call to action (spec §11), told as the closing page of the story: it
 * scrolls over the 3D finale, where the planet settles back into its storybook,
 * the book closes and its cover lights up under the stars.
 */
export function FinalCta() {
  return (
    <section className="relative z-10 flex min-h-[150svh] flex-col justify-end pb-[18svh] md:min-h-[170svh]">
      <div className="container-site relative text-center">
        <Reveal>
          <p className="font-accent text-2xl text-ink/80 italic md:text-3xl">and so, the story begins…</p>
        </Reveal>
        <SplitHeading text="Ready to *s*tart?" className="mt-4 font-display text-display font-semibold tracking-tight text-ink" />
        <Reveal delay={0.1}>
          <p className="mx-auto mt-5 max-w-xl text-body text-muted">Create a free account and watch your first lesson today.</p>
        </Reveal>
        <Reveal delay={0.2} className="mt-10 flex justify-center">
          <MarketingButton href="/signup" variant="sun" size="lg">
            Start learning
          </MarketingButton>
        </Reveal>
      </div>
    </section>
  );
}
