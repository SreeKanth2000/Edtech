"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { Glyph } from "./icons";

type Kind = "city" | "tower" | "vault" | "board" | "colosseum" | "shrine" | "hall" | "spire" | "studio";
type ZoneDef = { href: string; name: string; sub: string; kind: Kind; x: number; y: number; w: number; tint: string; badge?: number };

/**
 * The hub: a papercraft archipelago. Each zone is a folded-paper island with its own landmark.
 * Hover lifts the island; a click flies the camera into it before the zone opens.
 */
export function WorldMap({ missions, dailyDone }: { missions: number; dailyDone: boolean }) {
  const ZONES: ZoneDef[] = [
    { href: "/arena/zone/economics", name: "Economics City", sub: "Markets, the central bank, factories", kind: "city", x: 22, y: 30, w: 26, tint: "#2f80ff" },
    { href: "/arena/zone/business", name: "Business Tower", sub: "Offices, the launch pad, the shop floor", kind: "tower", x: 52, y: 22, w: 22, tint: "#ff6b5e" },
    { href: "/arena/zone/accounting", name: "Accounting Vault", sub: "Ledgers, safes and coin stacks", kind: "vault", x: 80, y: 32, w: 22, tint: "#3dd6a3" },
    { href: "/arena/missions", name: "Missions Board", sub: "Games your teachers set", kind: "board", x: 14, y: 72, w: 17, tint: "#ffc83d", badge: missions },
    { href: "/arena/multiplayer", name: "Multiplayer Arena", sub: "Play a friend, live", kind: "colosseum", x: 36, y: 70, w: 19, tint: "#ff6b5e" },
    { href: "/arena/daily", name: "Daily Shrine", sub: dailyDone ? "Done today. Back tomorrow" : "Today's challenge is waiting", kind: "shrine", x: 56, y: 62, w: 15, tint: "#ffc83d", badge: dailyDone ? 0 : 1 },
    { href: "/arena/trophies", name: "Trophy Hall", sub: "Badges and boss crowns", kind: "hall", x: 72, y: 76, w: 16, tint: "#c9a8ff" },
    { href: "/arena/leaderboard", name: "Leaderboard Tower", sub: "This week's top players", kind: "spire", x: 90, y: 66, w: 12, tint: "#2f80ff" },
    { href: "/arena/profile", name: "Gamer Profile", sub: "Your stats, avatar and progress", kind: "studio", x: 86, y: 92, w: 0, tint: "#3dd6a3" },
  ];
  const router = useRouter();
  const cam = useRef<HTMLDivElement>(null);

  const fly = (e: React.MouseEvent<HTMLAnchorElement>, z: ZoneDef) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || !cam.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (window.innerWidth < 768) return; // phones use the list, no camera
    e.preventDefault();
    router.prefetch(z.href);
    cam.current.style.transformOrigin = `${z.x}% ${z.y}%`;
    cam.current.animate([{ transform: "scale(1)", opacity: 1 }, { transform: "scale(2.6)", opacity: 0 }], {
      duration: 560,
      easing: "cubic-bezier(0.77, 0, 0.175, 1)",
      fill: "forwards",
    }).onfinish = () => router.push(z.href);
  };

  const islands = ZONES.filter((z) => z.w > 0);
  return (
    <>
      {/* Desktop and tablet: the island map. */}
      <div className="arena-sea relative hidden overflow-hidden rounded-[28px] md:block">
        <div ref={cam} className="relative aspect-[16/9] w-full">
          <Waves />
          {islands.map((z, i) => (
            <Link
              key={z.href}
              href={z.href}
              onClick={(e) => fly(e, z)}
              className="arena-island group absolute -translate-x-1/2 -translate-y-1/2 rounded-3xl focus-visible:outline-3 focus-visible:outline-offset-4"
              style={{ left: `${z.x}%`, top: `${z.y}%`, width: `${z.w}%`, ["--i" as string]: i, ["--tint" as string]: z.tint }}
            >
              {/* Islands float at different depths, so the map tilts gently with the pointer. */}
              <span className="arena-island-art block" data-depth={8 + (i % 3) * 5}>
                <IslandArt kind={z.kind} tint={z.tint} />
              </span>
              <span className="arena-island-label absolute top-full left-1/2 mt-1 w-max max-w-[16rem] -translate-x-1/2 rounded-2xl bg-surface/95 px-3 py-1.5 text-center shadow-[0_6px_20px_-8px_rgb(27_35_64/0.35)]">
                <span className="block font-display text-sm text-ink lg:text-base">{z.name}</span>
                <span className="arena-island-sub block text-xs text-muted">{z.sub}</span>
              </span>
              {!!z.badge && (
                <span className="absolute top-[8%] right-[8%] grid min-w-6 place-items-center rounded-full bg-coral px-1.5 py-0.5 text-xs font-bold text-white tabular-nums shadow-md">
                  {z.kind === "shrine" ? "!" : z.badge}
                </span>
              )}
            </Link>
          ))}
          <Link href="/arena/profile" className="arena-btn absolute right-4 bottom-4 flex items-center gap-2 rounded-full bg-surface px-4 py-2 font-display text-sm text-ink shadow-md">
            <Glyph name="chart" size={16} /> Gamer profile
          </Link>
        </div>
      </div>

      {/* Phones: the same places as a list of cards. */}
      <ul className="grid gap-3 sm:grid-cols-2 md:hidden">
        {ZONES.map((z, i) => (
          <li key={z.href} className="rise-in" style={{ animationDelay: `${i * 50}ms` }}>
            <Link href={z.href} className="arena-panel lift flex items-center gap-3 p-3">
              <span className="w-20 shrink-0">
                <IslandArt kind={z.kind} tint={z.tint} />
              </span>
              <span className="min-w-0">
                <span className="block font-display text-lg text-ink">{z.name}</span>
                <span className="block text-sm text-muted">{z.sub}</span>
              </span>
              {!!z.badge && <span className="ml-auto rounded-full bg-coral px-2 text-xs font-bold text-white">{z.kind === "shrine" ? "New" : z.badge}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function Waves() {
  return (
    <svg className="absolute inset-0 h-full w-full" viewBox="0 0 160 90" preserveAspectRatio="none" aria-hidden="true">
      {[18, 40, 62, 82].map((y, i) => (
        <path key={y} className="arena-wave" style={{ animationDelay: `${-i * 1.7}s` }} d={`M-10 ${y} q10 -2.5 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0`} fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth=".5" strokeLinecap="round" />
      ))}
    </svg>
  );
}

/** A folded-paper island (three facets) carrying the zone's landmark. */
export function IslandArt({ kind, tint }: { kind: Kind | string; tint: string }) {
  return (
    <svg viewBox="0 0 200 170" className="block h-auto w-full overflow-visible" aria-hidden="true">
      <ellipse className="arena-island-shadow" cx="100" cy="158" rx="78" ry="9" fill="#1b2340" opacity=".12" />
      {/* Island: top facet, front-left and front-right faces. */}
      <path d="M20 112 64 92h76l40 20-44 22H62z" fill="#a6e8c9" />
      <path d="M20 112 62 134l-6 18-30-16z" fill="#6cc9a0" />
      <path d="M62 134h74l-8 20H56z" fill="#57b88e" />
      <path d="M136 134l44-22-6 20-46 22z" fill="#3f9d76" />
      <g className="arena-landmark">{LANDMARK[kind as Kind]?.(tint)}</g>
    </svg>
  );
}

const glass = (x: number, y: number, w: number, h: number) => <rect x={x} y={y} width={w} height={h} rx="1.5" fill="#fff" opacity=".7" />;

const LANDMARK: Record<Kind, (t: string) => React.ReactNode> = {
  city: (t) => (
    <g>
      <path d="M46 112V70l14-8 14 8v42z" fill={t} />
      <path d="M60 62v50h14V70z" fill="#000" opacity=".12" />
      {glass(51, 76, 6, 6)}
      {glass(51, 88, 6, 6)}
      <path d="M82 112V44l20-10 20 10v68z" fill="#fff9f0" stroke="#1b2340" strokeOpacity=".15" />
      <path d="M102 34v78h20V44z" fill="#1b2340" opacity=".08" />
      <path d="M90 56h8M90 66h8M90 76h8M106 56h8M106 66h8M106 76h8" stroke={t} strokeWidth="3" />
      <path d="M128 112V82h24v30z" fill="#ffc83d" />
      <path d="M128 82l12-10 12 10z" fill="#ff6b5e" />
      <path d="M150 74v-12h6v12" fill="#cfd6e6" />
      <circle className="arena-smoke" cx="153" cy="56" r="4" fill="#fff" opacity=".8" />
    </g>
  ),
  tower: (t) => (
    <g>
      <path d="M78 112V30l22-14 22 14v82z" fill={t} />
      <path d="M100 16v96h22V30z" fill="#000" opacity=".14" />
      {[38, 52, 66, 80, 94].map((y) => (
        <g key={y}>
          {glass(85, y, 8, 7)}
          {glass(105, y, 8, 7)}
        </g>
      ))}
      <path d="M140 112V96l8-22 8 22v16z" fill="#fff9f0" stroke="#1b2340" strokeOpacity=".2" />
      <path className="arena-rocket-flame" d="M144 112l4 10 4-10z" fill="#ffc83d" />
      <path d="M44 112V92h26v20z" fill="#ffc83d" />
      <path d="M42 92h30l-4-8H46z" fill="#ff6b5e" />
    </g>
  ),
  vault: (t) => (
    <g>
      <path d="M58 112V62l42-16 42 16v50z" fill="#fff9f0" stroke="#1b2340" strokeOpacity=".15" />
      <path d="M100 46v66h42V62z" fill="#1b2340" opacity=".07" />
      <circle cx="100" cy="86" r="18" fill={t} />
      <circle cx="100" cy="86" r="10" fill="none" stroke="#fff" strokeWidth="3" />
      <path className="arena-dial" d="M100 76v6M100 90v6M90 86h6M104 86h6" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
      <g fill="#ffc83d" stroke="#b8860b" strokeWidth="1">
        <ellipse cx="44" cy="110" rx="10" ry="4" />
        <ellipse cx="44" cy="104" rx="10" ry="4" />
        <ellipse cx="44" cy="98" rx="10" ry="4" />
        <ellipse cx="156" cy="110" rx="9" ry="3.6" />
        <ellipse cx="156" cy="104" rx="9" ry="3.6" />
      </g>
    </g>
  ),
  board: (t) => (
    <g>
      <path d="M60 112V62M140 112V62" stroke="#8a6a3d" strokeWidth="5" />
      <path d="M52 56h96v42H52z" fill="#c8a06a" />
      <path className="arena-note" d="M60 62h26v22H60z" fill="#fff9f0" />
      <path d="M92 64h24v20H92z" fill={t} />
      <path d="M122 60h20v24h-20z" fill="#fff9f0" />
      <circle cx="73" cy="64" r="2" fill="#ff6b5e" />
    </g>
  ),
  colosseum: (t) => (
    <g>
      <ellipse cx="100" cy="104" rx="56" ry="12" fill="#cfd6e6" />
      <path d="M44 104V72a56 14 0 0 1 112 0v32a56 12 0 0 0-112 0z" fill="#fff9f0" stroke="#1b2340" strokeOpacity=".15" />
      {[54, 68, 82, 96, 110, 124, 138].map((x) => (
        <path key={x} d={`M${x} 98v-16a4 4 0 0 1 8 0v16`} fill={t} opacity=".85" />
      ))}
      <path className="arena-flag" d="M100 58V36l18 6-18 6" fill="#ffc83d" stroke="#1b2340" strokeOpacity=".3" />
    </g>
  ),
  shrine: (t) => (
    <g>
      <path d="M62 112V70M138 112V70" stroke={t} strokeWidth="8" />
      <path d="M50 68h100l-6-10H56z" fill="#ff6b5e" />
      <path d="M58 80h84" stroke="#ff6b5e" strokeWidth="5" />
      <circle className="arena-orb" cx="100" cy="94" r="10" fill="#fff" />
    </g>
  ),
  hall: (t) => (
    <g>
      <path d="M56 112V74h88v38z" fill="#fff9f0" stroke="#1b2340" strokeOpacity=".15" />
      <path d="M50 74 100 50l50 24z" fill={t} />
      {[64, 82, 100, 118, 134].map((x) => (
        <path key={x} d={`M${x} 78v32`} stroke="#cfd6e6" strokeWidth="5" />
      ))}
      <path className="arena-trophy" d="M92 40h16v8a8 8 0 0 1-16 0zM100 56v4" fill="#ffc83d" stroke="#b8860b" strokeWidth="1.2" />
    </g>
  ),
  spire: (t) => (
    <g>
      <path d="M86 112V40l14-26 14 26v72z" fill={t} />
      <path d="M100 14v98h14V40z" fill="#000" opacity=".14" />
      {[50, 64, 78, 92].map((y) => (
        <g key={y}>{glass(95, y, 10, 6)}</g>
      ))}
      <circle className="arena-orb" cx="100" cy="10" r="5" fill="#ffc83d" />
    </g>
  ),
  studio: (t) => (
    <g>
      <path d="M70 112V80h60v32z" fill={t} />
    </g>
  ),
};
