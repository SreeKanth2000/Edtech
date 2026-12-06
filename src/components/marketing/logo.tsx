import { brand } from "@/config/brand";

/** The six paper triangles of the logo mark, in order around the hexagon. */
export const LOGO_COLORS = ["var(--brand)", "var(--accent)", "var(--coral)", "var(--mint)", "var(--brand-strong)", "var(--accent)"];

/** Corner k of a hexagon inside a box of width √3 and height 2, as percentages of that box. */
const corner = (k: number) => {
  const a = ((-90 + 60 * k) * Math.PI) / 180;
  return [50 + (Math.cos(a) * 100) / Math.sqrt(3), 50 + Math.sin(a) * 50] as const;
};

/** clip-path polygon for triangle k (centre, corner k, corner k+1), shared with the loader. */
export const trianglePath = (k: number) => {
  const [x1, y1] = corner(k);
  const [x2, y2] = corner(k + 1);
  return `polygon(50% 50%, ${x1.toFixed(2)}% ${y1.toFixed(2)}%, ${x2.toFixed(2)}% ${y2.toFixed(2)}%)`;
};

/** Paper hexagon mark: six folded triangles. */
export function LogoMark({ className = "size-9" }: { className?: string }) {
  const w = Math.sqrt(3);
  const pts = (k: number) =>
    [corner(k), corner(k + 1)].map(([x, y]) => `${((x / 100) * w).toFixed(3)},${((y / 100) * 2).toFixed(3)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w.toFixed(3)} 2`} className={className} aria-hidden>
      {LOGO_COLORS.map((c, k) => (
        <polygon
          key={k}
          points={`${(w / 2).toFixed(3)},1 ${pts(k)}`}
          fill={c}
          stroke="rgba(27,35,64,0.18)"
          strokeWidth="0.02"
          strokeLinejoin="round"
          style={{ filter: k % 2 ? "brightness(0.93)" : undefined }}
        />
      ))}
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark className="h-9 w-auto transition-transform duration-300 group-hover:rotate-[30deg]" />
      <span className="font-display text-2xl font-semibold tracking-tight text-ink">{brand.name}</span>
    </span>
  );
}
