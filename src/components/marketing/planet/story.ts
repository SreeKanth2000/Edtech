/**
 * The homepage story: one world, five chapters, driven by scroll.
 *
 *   s 0 → 1   Chapter I    the closed storybook opens; the planet rises (hero + journey), day
 *   s 1 → 2   (pull back)  away from the globe until the solar system around it is in view
 *   s 2 → 3   Chapter II   among the stars (Subjects), night
 *   s 3 → 4   (flight)     a shooting star leads down into the forest
 *   s 4 → 5   Chapter III  the whispering forest (How it works, Courses), dusk
 *   s 5 → 6   (flight)     up above the canopy as the sun rises
 *   s 6 → 7   Chapter IV   first light (Boards, Pricing, FAQ), dawn
 *   s 7 → 8   (flight)     home to the first book
 *   s 8 → 9   Chapter V    the last page (final call to action), night
 *
 * No three.js here: the page's main bundle uses this for the CSS sky too.
 */

export const STORY = { act1: 0, space: 2, forest: 4, meadow: 6, finale: 8 } as const;

export function clamp01(x: number): number {
  return Math.min(Math.max(x, 0), 1);
}
export function smoothstep(x: number): number {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}
/** 0 → 1 as s goes from a to b (smoothed). */
export function ramp(s: number, a: number, b: number): number {
  return smoothstep((s - a) / (b - a));
}
/** 1 inside [a, b], fading to 0 over `fade` on either side. */
export function band(s: number, a: number, b: number, fade = 0.3): number {
  return Math.min(ramp(s, a - fade, a), 1 - ramp(s, b, b + fade));
}
/**
 * Where the flights happen inside each chapter break: the middle half only,
 * so the sky never changes while text from either side is still on screen.
 */
export function flight(s: number, breakIndex: 1 | 3 | 5 | 7): number {
  return ramp(s, breakIndex + 0.22, breakIndex + 0.78);
}

type RGB = [number, number, number];
export type Palette = {
  top: RGB;
  mid: RGB;
  bottom: RGB;
  /** 0..1: starfield, galaxy and nebula strength. */
  stars: number;
  nebula: number;
  key: number;
  keyColor: RGB;
  ambient: number;
  ambientColor: RGB;
  /** 0..1 fog density (the forest at dusk). */
  fog: number;
  /** Text colour for chapter titles drawn straight on the sky. */
  ink: RGB;
};

const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

function palette(p: { top: string; mid: string; bottom: string; stars: number; nebula: number; key: number; keyColor: string; ambient: number; ambientColor: string; fog: number; ink: string }): Palette {
  return { ...p, top: hex(p.top), mid: hex(p.mid), bottom: hex(p.bottom), keyColor: hex(p.keyColor), ambientColor: hex(p.ambientColor), ink: hex(p.ink) };
}

export const PALETTES = {
  day: palette({ top: "#fff9f0", mid: "#fdf4ea", bottom: "#dcecff", stars: 0, nebula: 0, key: 2.2, keyColor: "#fff1d6", ambient: 0.55, ambientColor: "#ffffff", fog: 0, ink: "#1b2340" }),
  space: palette({ top: "#04061a", mid: "#0c1236", bottom: "#24184a", stars: 1, nebula: 1, key: 1.5, keyColor: "#ffe2b0", ambient: 0.3, ambientColor: "#8fa2ff", fog: 0, ink: "#eef1fb" }),
  dusk: palette({ top: "#0a1030", mid: "#262660", bottom: "#5e4479", stars: 0.75, nebula: 0.12, key: 0.75, keyColor: "#a8bbff", ambient: 0.5, ambientColor: "#7f88d8", fog: 1, ink: "#eef1fb" }),
  dawn: palette({ top: "#d4e6ff", mid: "#fff0e2", bottom: "#ffd8c4", stars: 0, nebula: 0, key: 2.1, keyColor: "#ffd9a8", ambient: 0.62, ambientColor: "#fff3e6", fog: 0.25, ink: "#1b2340" }),
  night: palette({ top: "#03050e", mid: "#0d1434", bottom: "#29225a", stars: 1, nebula: 0.45, key: 1.1, keyColor: "#ffd58a", ambient: 0.35, ambientColor: "#8090ff", fog: 0, ink: "#eef1fb" }),
};

/** Sky keyframes along the story: each change happens inside a break's flight window. */
const KEYS: [number, Palette][] = [
  [0, PALETTES.day],
  [1.04, PALETTES.day],
  [1.72, PALETTES.space],
  [3.22, PALETTES.space],
  [3.78, PALETTES.dusk],
  [5.22, PALETTES.dusk],
  [5.78, PALETTES.dawn],
  [7.22, PALETTES.dawn],
  [7.78, PALETTES.night],
];

const mixRGB = (a: RGB, b: RGB, t: number, out: RGB): RGB => {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
};

export function mixPalette(a: Palette, b: Palette, t: number, out: Palette): Palette {
  mixRGB(a.top, b.top, t, out.top);
  mixRGB(a.mid, b.mid, t, out.mid);
  mixRGB(a.bottom, b.bottom, t, out.bottom);
  mixRGB(a.keyColor, b.keyColor, t, out.keyColor);
  mixRGB(a.ambientColor, b.ambientColor, t, out.ambientColor);
  mixRGB(a.ink, b.ink, t, out.ink);
  out.stars = a.stars + (b.stars - a.stars) * t;
  out.nebula = a.nebula + (b.nebula - a.nebula) * t;
  out.key = a.key + (b.key - a.key) * t;
  out.ambient = a.ambient + (b.ambient - a.ambient) * t;
  out.fog = a.fog + (b.fog - a.fog) * t;
  return out;
}

export function newPalette(): Palette {
  return mixPalette(PALETTES.day, PALETTES.day, 0, { ...PALETTES.day, top: [0, 0, 0], mid: [0, 0, 0], bottom: [0, 0, 0], keyColor: [0, 0, 0], ambientColor: [0, 0, 0], ink: [0, 0, 0] });
}

/**
 * The sky at story position s. With `cut` (reduced motion) the palettes switch
 * at the middle of each break instead of blending.
 */
export function skyAt(s: number, out: Palette, cut = false): Palette {
  for (let i = KEYS.length - 1; i >= 0; i--) {
    if (s >= KEYS[i][0]) {
      const next = KEYS[i + 1];
      if (!next) return mixPalette(KEYS[i][1], KEYS[i][1], 0, out);
      const t = (s - KEYS[i][0]) / (next[0] - KEYS[i][0]);
      return mixPalette(KEYS[i][1], next[1], cut ? (t < 0.5 ? 0 : 1) : smoothstep(t), out);
    }
  }
  return mixPalette(KEYS[0][1], KEYS[0][1], 0, out);
}

export const css = (c: RGB) => `rgb(${Math.round(c[0] * 255)} ${Math.round(c[1] * 255)} ${Math.round(c[2] * 255)})`;
