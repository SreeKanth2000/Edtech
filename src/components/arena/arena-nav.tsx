"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Glyph } from "./icons";

const ITEMS = [
  { href: "/arena", label: "World map", glyph: "map" },
  { href: "/arena/missions", label: "Missions", glyph: "scroll" },
  { href: "/arena/daily", label: "Daily challenge", glyph: "shrine" },
  { href: "/arena/multiplayer", label: "Multiplayer", glyph: "users" },
  { href: "/arena/trophies", label: "Trophy hall", glyph: "trophy" },
  { href: "/arena/leaderboard", label: "Leaderboard", glyph: "tower" },
  { href: "/arena/profile", label: "Gamer profile", glyph: "chart" },
];

export function ArenaNav({ missions }: { missions: number }) {
  const path = usePathname();
  return (
    <nav aria-label="Brain Arena" className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none]">
      {ITEMS.map((i) => {
        const active = i.href === "/arena" ? path === "/arena" : path.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? "page" : undefined}
            className="flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-muted transition-colors duration-150 hover:bg-bg hover:text-ink aria-[current=page]:bg-ink aria-[current=page]:text-white"
          >
            <Glyph name={i.glyph} size={16} />
            {i.label}
            {i.href === "/arena/missions" && missions > 0 && <span className="rounded-full bg-coral px-1.5 text-[11px] text-white tabular-nums">{missions}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
