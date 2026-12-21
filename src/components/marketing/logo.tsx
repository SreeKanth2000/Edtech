import { useId } from "react";
import { brand } from "@/config/brand";
import { Accent } from "./accent";

/**
 * High Achievers logo: a folded-paper summit (mint foothill, sky-blue peak with
 * a paper snow cap and a glass highlight, coral ridge) under a sunshine star.
 * The same pieces, in the same 64×64 box, are exported as files in public/brand
 * (scripts/brand/gen-logo.cjs) and animated by the loader. docs/BRAND.md has the rules.
 */
export const MARK_PIECES = [
  { id: "hill", points: "1,58 19,27 33,58", fill: "#3DD6A3", mono: 0.55 },
  { id: "hill-shade", points: "19,27 33,58 26,58", fill: "#25B887", mono: 0.7 },
  { id: "peak", points: "11,58 36,7 39,58", fill: "#2F80FF", mono: 0.85 },
  { id: "peak-shade", points: "36,7 63,58 39,58", fill: "#1A5FD6", mono: 1 },
  { id: "cap", points: "36,7 29,21.3 32.6,19 35.4,22.8 37,24", fill: "#FFFFFF", mono: 0 },
  { id: "cap-shade", points: "36,7 37,24 39.6,20.4 42.6,19.5", fill: "#D6E6FF", mono: 0 },
  { id: "ridge", points: "41,58 52,45 63,58", fill: "#FF6B5E", mono: 0.7 },
  { id: "ridge-shade", points: "52,45 63,58 55,58", fill: "#E9554A", mono: 0.85 },
] as const;
export const MARK_STAR = "M52 2.5l2.3 5.6 5.7 2.4-5.7 2.3L52 18.5l-2.3-5.7-5.7-2.3 5.7-2.4z";

/** Which group each piece belongs to, for the hover animation (globals.css, "Logo"). */
const GROUP: Record<string, string> = { hill: "hill", "hill-shade": "hill", ridge: "ridge", "ridge-shade": "ridge" };

/**
 * The logomark. tone="mono" draws it in one colour (currentColor), facets told
 * apart by opacity and the snow cap knocked out: for single-colour print, dark
 * photos or embossing.
 */
export function LogoMark({ className = "size-9", tone = "color" }: { className?: string; tone?: "color" | "mono" }) {
  const glass = useId();
  const mono = tone === "mono";
  return (
    <svg viewBox="0 0 64 64" className={`ha-mark ${className}`} aria-hidden>
      {!mono && (
        <defs>
          <linearGradient id={glass} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity=".75" />
            <stop offset=".5" stopColor="#C9F5FF" stopOpacity=".35" />
            <stop offset="1" stopColor="#FFE2F1" stopOpacity=".1" />
          </linearGradient>
        </defs>
      )}
      <g className="ha-peak">
        {MARK_PIECES.map((p) =>
          mono && p.mono === 0 ? null : (
            <polygon
              key={p.id}
              data-piece={p.id}
              data-group={GROUP[p.id] ?? "peak"}
              points={p.points}
              fill={mono ? "currentColor" : p.fill}
              fillOpacity={mono ? p.mono : undefined}
            />
          ),
        )}
        {!mono && <polygon data-piece="glass" data-group="peak" points="18.5,53 31.5,27.5 26.5,53" fill={`url(#${glass})`} />}
      </g>
      <path data-piece="star" className="ha-star" d={MARK_STAR} fill={mono ? "currentColor" : "#FFC83D"} />
    </svg>
  );
}

/** "High Achievers" in the headline style, live text so it stays crisp and selectable. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-display font-semibold tracking-tight whitespace-nowrap [&_.accent-letter]:ml-[0.1em] ${className}`}>
      <Accent text={brand.accentName} />
    </span>
  );
}

/**
 * Horizontal lockup (header, footer, dashboards). Inside a .group link the mark
 * does a small fold-and-settle on hover or tap; see "Logo" in globals.css.
 */
export function Logo({ className = "", tone = "color" }: { className?: string; tone?: "color" | "mono" }) {
  return (
    <span className={`ha-logo inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark className="h-9 w-9" tone={tone} />
      <Wordmark className={`text-2xl ${tone === "mono" ? "" : "text-ink"}`} />
    </span>
  );
}

/** Stacked lockup: the mark centred above the name (loader, square spaces). */
export function LogoStacked({ className = "" }: { className?: string }) {
  return (
    <span className={`ha-logo inline-flex flex-col items-center gap-2 ${className}`}>
      <LogoMark className="h-16 w-16" />
      <Wordmark className="text-3xl text-ink" />
    </span>
  );
}
