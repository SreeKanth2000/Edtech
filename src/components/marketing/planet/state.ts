/**
 * Mutable state shared between the DOM (scroll, intro) and the 3D scene.
 * Plain object, read every frame inside useFrame: no React re-renders.
 */
export const stage = {
  /** Scroll journey: 0 hero, 1 Classes 1–5, 2 Classes 6–8, 3 Classes 9–12. Set by the journey section. */
  journey: 0,
  /** performance.now() / 1000 when the scene's intro started; Infinity before. */
  introAt: Number.POSITIVE_INFINITY,
  /** Reduced motion: no orbit, float, drift or parallax. */
  frozen: false,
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
