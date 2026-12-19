/**
 * A progress ring that draws itself in once (pure CSS: stroke-dashoffset on a
 * pathLength of 1, house ease-out). Server-rendered and readable without JS.
 */
export function ProgressRing({
  value,
  size = 56,
  stroke = 6,
  label,
  color = "var(--brand-strong)",
  delay = 0,
}: {
  /** 0 to 1. */
  value: number;
  size?: number;
  stroke?: number;
  /** Accessible label, e.g. "40% of lessons completed". */
  label: string;
  color?: string;
  delay?: number;
}) {
  const v = Math.max(0, Math.min(1, value));
  const r = (size - stroke) / 2;
  return (
    <span role="img" aria-label={label} className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} className="text-line" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray="1 1"
          className="ring-draw"
          style={{ "--ring-to": String(1 - v), animationDelay: `${delay}ms`, strokeDashoffset: 1 - v, opacity: v === 0 ? 0 : 1 } as React.CSSProperties}
        />
      </svg>
      <span aria-hidden className="font-display text-[0.8rem] font-semibold tabular-nums">
        {Math.round(v * 100)}%
      </span>
    </span>
  );
}
