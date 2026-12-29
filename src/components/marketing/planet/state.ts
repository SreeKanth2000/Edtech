/**
 * Mutable state shared between the DOM (scroll, intro) and the 3D scene.
 * Plain object, read every frame inside useFrame: no React re-renders.
 */
export const stage = {
  /** Scroll journey: 0 hero, 1 IGCSE, 2 AS & A Level, 3 IBDP. Set by the journey section. */
  journey: 0,
  /** performance.now() / 1000 when the scene's intro started; Infinity before. */
  introAt: Number.POSITIVE_INFINITY,
  /** Reduced motion: no orbit, float, drift or parallax. */
  frozen: false,
  /**
   * Whole-page story position (see story.ts): 0 Act I (hero + journey), 1 flight to
   * space, 2 space, 3 flight to the forest, 4 forest, 5 dawn rise, 6 meadow, 7 flight
   * home, 8 finale. Set by the story director from scroll.
   */
  story: 0,
  /** The unpinned journey (still mode) has reached the screen: it shows its own stills, so the hero's hides. */
  stillJourney: false,
  /** The opening book cover: 0 closed (top of the page) → 1 fully opened, the hero in place. Set by BookCover. */
  cover: 0,
  /** Subject row hovered or open in the Subjects section (index), or -1. */
  focusSubject: -1,
  /** True for a frame or two at start-up so every set compiles its shaders before the first flight. */
  warm: false,
  /** The planet's current float offset (y), for things that react to it. */
  planetY: 0,
};

export const now = () => performance.now() / 1000;

/** GSAP-style back.out(s) easing, for scene animations driven by useFrame. */
export function backOut(t: number, s = 1.6): number {
  const x = Math.min(Math.max(t, 0), 1) - 1;
  return 1 + (s + 1) * x * x * x + s * x * x;
}

export function smooth(t: number): number {
  const x = Math.min(Math.max(t, 0), 1);
  return x * x * (3 - 2 * x);
}

/** 0..1 progress of an intro item that starts `delay` s after the intro and lasts `dur` s. */
export function introProgress(delay: number, dur: number): number {
  if (stage.frozen) return 1;
  return Math.min(Math.max((now() - stage.introAt - delay) / dur, 0), 1);
}

const clamp = (x: number) => Math.min(Math.max(x, 0), 1);

/** How far the opening book has opened (0 closed → 1 open). Reduced motion: a cut half way. */
export function coverOpen(): number {
  if (stage.frozen) return stage.cover > 0.3 ? 1 : 0;
  return smooth(clamp((stage.cover - 0.1) / 0.5));
}

/** The globe rising out of the opened book (0 hidden in the pages → 1 in place). */
export function coverRise(): number {
  if (stage.frozen) return stage.cover > 0.3 ? 1 : 0;
  return smooth(clamp((stage.cover - 0.32) / 0.5));
}
