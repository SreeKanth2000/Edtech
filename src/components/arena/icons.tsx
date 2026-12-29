import type { SVGProps } from "react";

/**
 * Brain Arena's icon set: one 24-unit grid, 1.75 strokes, round joins. Badges, the HUD and the
 * game cabinets all draw from here, so the arena never mixes in emoji or a second icon style.
 */
const P: Record<string, string> = {
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4",
  more: "M5 12h14M13 6l6 6-6 6",
  pad: "M6 9h12a4 4 0 0 1 4 4v1a3 3 0 0 1-5.4 1.8L15.5 14h-7l-1.1 1.8A3 3 0 0 1 2 14v-1a4 4 0 0 1 4-4ZM8 11v2M7 12h2M15.5 11.5h.01M17.5 13h.01",
  ten: "M5 8l2-1v10M11 7h4a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2",
  arena: "M3 20h18M5 20V10l7-5 7 5v10M9 20v-5h6v5M12 5V2l3 1-3 1",
  compass: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM15.5 8.5l-2 5-5 2 2-5 5-2Z",
  stick: "M4 14h16v5H4zM12 14V8M12 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  flame: "M12 21c3.9 0 6-2.6 6-6 0-4-3-6-4-9-1 2-2 3-3 3 0-2-1-3-2-4 0 4-3 6-3 10 0 3.4 2.1 6 6 6ZM12 21c-1.7 0-3-1.2-3-3 0-2 1.5-3 2-4.5.8 1.2 1.6 1.5 2.4 1.5.4 1 .6 1.8.6 3 0 1.8-.6 3-2 3",
  comet: "M14 10a4 4 0 1 0 0 0ZM11 13 3 21M10 9 4 15M15 14l-6 6",
  volcano: "M3 21h18l-5-10h-6L3 21ZM10 11l1-3h2l1 3M12 5V2M9 4 7.5 2.5M15 4l1.5-1.5",
  star: "m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z",
  stars: "m9 7 1.6 3.3 3.6.5-2.6 2.6.6 3.6L9 15.3 5.8 17l.6-3.6-2.6-2.6 3.6-.5L9 7ZM17 3l.9 1.9 2.1.3-1.5 1.5.4 2.1L17 7.8l-1.9 1 .4-2.1L14 5.2l2.1-.3L17 3Z",
  gem: "M6 3h12l3 6-9 12L3 9l3-6ZM3 9h18M9 3l3 18M15 3l-3 18",
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 12h.01",
  hands: "M7 11V6a1.5 1.5 0 0 1 3 0v4M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M16 9a1.5 1.5 0 0 1 3 0v4a8 8 0 0 1-8 8h-.5A6.5 6.5 0 0 1 5 16.5L3.6 13a1.5 1.5 0 0 1 2.6-1.4L7 13",
  trophy: "M8 4h8v5a4 4 0 0 1-8 0V4ZM8 6H4v1a3 3 0 0 0 4 3M16 6h4v1a3 3 0 0 1-4 3M12 13v4M8 21h8M9 17h6l1 4H8l1-4Z",
  scroll: "M7 4h11a2 2 0 0 1 2 2v1h-4M7 4a2 2 0 0 0-2 2v12a2 2 0 0 1-2 2h11a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2M9 9h4M9 13h4",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2",
  dragon: "M4 18c2-1 3-3 3-6a5 5 0 0 1 10 0c0 2 1 3 3 3l-2 3h-5l-2-3-3 3H4ZM9 8 7 4M15 8l2-4M10.5 11h.01M13.5 11h.01",
  book: "M4 5a2 2 0 0 1 2-2h12v15H6a2 2 0 0 0-2 2V5ZM4 20a2 2 0 0 0 2 1h12v-3M8 7h6",
  books: "M4 4h4v16H4zM8 6h4v14H8zM13.5 6.5l3.6-1 3.4 13.6-3.6 1-3.4-13.6Z",
  coin: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z",
  heart: "M12 20s-8-4.8-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6.2-8 11-8 11Z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2",
  pause: "M8 5v14M16 5v14",
  play: "M7 4.5v15l12-7.5-12-7.5Z",
  sound: "M4 9h4l5-4v14l-5-4H4V9ZM17 9a4 4 0 0 1 0 6M19.5 6.5a7.5 7.5 0 0 1 0 11",
  mute: "M4 9h4l5-4v14l-5-4H4V9ZM17 9.5l5 5M22 9.5l-5 5",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7l1-8Z",
  lock: "M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4",
  users: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14a6.5 6.5 0 0 1 3.5 6",
  crown: "M3 8l4.5 4L12 5l4.5 7L21 8l-2 10H5L3 8Z",
  map: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2ZM9 4v14M15 6v14",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2ZM10 20a2 2 0 0 0 4 0",
  back: "M15 5l-7 7 7 7",
  close: "M6 6l12 12M18 6 6 18",
  check: "m5 12.5 4.5 4.5L19 7",
  cross: "M7 7l10 10M17 7 7 17",
  chart: "M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3",
  shrine: "M4 7h16M6 7v13M18 7v13M3 4h18M9 11h6M10 20v-5h4v5",
  tower: "M8 21V8l4-5 4 5v13M6 21h12M10 11h4M10 15h4",
  vault: "M4 4h16v16H4zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 8V6M12 18v-2M8 12H6M18 12h-2",
  city: "M3 21h18M5 21V10h4v11M9 21V5h6v16M15 21v-8h4v8M11 8h2M11 11h2M11 14h2",
  sword: "M14.5 3H21v6.5L10 20.5 3.5 14 14.5 3ZM7 17l-4 4M5 12l7 7",
  share: "M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8.6 13.5l6.8 4M15.4 6.5l-6.8 4",
  shuffle: "M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3",
  hint: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.4.3.5.8.5 1.1v1h6v-1c0-.3.1-.8.5-1.1A6 6 0 0 0 12 3Z",
  flag: "M5 21V4M5 4h12l-2 4 2 4H5",
  dice: "M4 4h16v16H4zM8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01",
};

export type GlyphName = keyof typeof P | string;

export function Glyph({ name, size = 20, ...rest }: { name: GlyphName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <path d={P[name] ?? P.star} />
    </svg>
  );
}
