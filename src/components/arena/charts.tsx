"use client";

import { useState } from "react";

/**
 * Gamer-profile charts, hand-drawn in SVG. Subject colours passed the palette validator
 * (CVD and contrast on white); everything else is one hue, so colour never has to carry identity alone.
 */
export const SUBJECT_COLOR: Record<string, string> = { economics: "#2f80ff", business: "#e8590c", accounting: "#0b8a6a" };

export function XpChart({ points }: { points: { day: string; xp: number; level: number; games: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (points.length < 2)
    return <p className="grid h-40 place-items-center rounded-2xl bg-bg text-sm text-muted">Play on two different days to see your XP line.</p>;
  const W = 600;
  const H = 180;
  const pad = { l: 44, r: 12, t: 12, b: 24 };
  const max = Math.max(...points.map((p) => p.xp));
  const min = Math.min(...points.map((p) => p.xp));
  const x = (i: number) => pad.l + (i / (points.length - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - min) / Math.max(1, max - min)) * (H - pad.t - pad.b);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.xp).toFixed(1)}`).join(" ");
  const area = `${line} L${x(points.length - 1)} ${H - pad.b} L${x(0)} ${H - pad.b} Z`;
  const h = hover != null ? points[hover] : null;
  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label={`Lifetime XP rose from ${min.toLocaleString("en-GB")} to ${max.toLocaleString("en-GB")} over ${points.length} days played`}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          setHover(Math.max(0, Math.min(points.length - 1, Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (points.length - 1)))));
        }}
        onPointerLeave={() => setHover(null)}
      >
        {[0, 0.5, 1].map((k) => {
          const v = Math.round(min + (max - min) * k);
          return (
            <g key={k}>
              <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="currentColor" className="text-line" strokeWidth="1" />
              <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" className="fill-muted text-[11px] tabular-nums">
                {v.toLocaleString("en-GB")}
              </text>
            </g>
          );
        })}
        <text x={pad.l} y={H - 6} className="fill-muted text-[11px]">
          {points[0].day}
        </text>
        <text x={W - pad.r} y={H - 6} textAnchor="end" className="fill-muted text-[11px]">
          {points[points.length - 1].day}
        </text>
        <path d={area} fill="#2f80ff" opacity=".1" className="chart-fade" />
        <path d={line} fill="none" stroke="#2f80ff" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="chart-draw" />
        {h && hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="#1b2340" strokeOpacity=".25" />
            <circle cx={x(hover)} cy={y(h.xp)} r="5" fill="#2f80ff" stroke="#fff" strokeWidth="2" />
          </g>
        )}
      </svg>
      {h && hover != null && (
        <div className="pointer-events-none absolute top-0 rounded-xl bg-ink px-3 py-1.5 text-xs text-white shadow-lg" style={{ left: `clamp(0px, calc(${(x(hover) / W) * 100}% - 60px), calc(100% - 140px))` }}>
          <b className="block">{h.day}</b>
          {h.xp.toLocaleString("en-GB")} XP · level {h.level} · {h.games} {h.games === 1 ? "game" : "games"}
        </div>
      )}
    </div>
  );
}

/** Horizontal bars, one hue (or a colour per row when it names a subject), value labelled at the end. */
export function Bars({ rows, percent, max: maxIn }: { rows: { label: string; value: number; color?: string; note?: string }[]; percent?: boolean; max?: number }) {
  const max = maxIn ?? Math.max(1, ...rows.map((r) => r.value));
  const format = (v: number) => (percent ? `${Math.round(v * 100)}%` : v.toLocaleString("en-GB"));
  return (
    <ul className="space-y-2">
      {rows.map((r, i) => (
        <li key={r.label} className="group grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm" title={r.note ?? `${r.label}: ${format(r.value)}`}>
          <span className="truncate text-ink">{r.label}</span>
          <span className="h-3 overflow-hidden rounded-full bg-bg">
            <span className="bar-grow block h-full rounded-full group-hover:brightness-110" style={{ width: `${(r.value / max) * 100}%`, background: r.color ?? "#2f80ff", animationDelay: `${i * 50}ms` }} />
          </span>
          <span className="w-14 text-right font-semibold tabular-nums text-ink">{format(r.value)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Twelve weeks of play, one square per day, darker for more games. */
export function StreakCalendar({ days, today }: { days: Map<string, number>; today: string }) {
  const end = new Date(`${today}T00:00:00Z`);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 83 - ((end.getUTCDay() + 6) % 7));
  const cells: { day: string; n: number }[] = [];
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = d.toISOString().slice(0, 10);
    cells.push({ day: key, n: days.get(key) ?? 0 });
  }
  const step = (n: number) => (n === 0 ? "#eef1f7" : n === 1 ? "#b9d3ff" : n <= 3 ? "#6fa5ff" : "#1f5fd1");
  const active = cells.filter((c) => c.n > 0).length;
  return (
    <div>
      <div className="grid grid-flow-col grid-rows-7 gap-1" role="img" aria-label={`Played on ${active} of the last ${cells.length} days`}>
        {cells.map((c, i) => (
          <span key={c.day} className="cal-pop size-3.5 rounded-[4px] sm:size-4" style={{ background: step(c.n), animationDelay: `${Math.min(i, 90) * 6}ms` }} title={`${c.day}: ${c.n ? `${c.n} ${c.n === 1 ? "game" : "games"}` : "no games"}`} />
        ))}
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
        Fewer
        {[0, 1, 2, 4].map((n) => (
          <span key={n} className="size-3 rounded-[3px]" style={{ background: step(n) }} />
        ))}
        More games
      </p>
    </div>
  );
}
