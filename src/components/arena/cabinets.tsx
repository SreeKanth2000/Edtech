"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { DIFFICULTY_LABEL, type Difficulty, type Level, type Subject } from "@/lib/arena/content";
import { playHref } from "@/lib/arena/params";
import { Glyph } from "./icons";

export type CabinetGame = {
  id: string;
  name: string;
  blurb: string;
  group: string;
  hue: string;
  length: "quick" | "long";
  multiplayer: boolean;
  accepts: string[];
  generated: boolean;
  open: boolean;
  best: number | null;
};

export const GAME_TINT: Record<string, string> = { brand: "#2f80ff", coral: "#ff6b5e", mint: "#3dd6a3", accent: "#ffc83d" };

/** A zone's arcade: filters across the top, one cabinet per game. */
export function Cabinets(p: {
  subject: Subject;
  games: CabinetGame[];
  topics: { id: string; title: string; count: number }[];
  level: Level;
  levels: { id: string; label: string }[];
  groups: { id: string; label: string }[];
  initialTopic: string | null;
}) {
  const router = useRouter();
  const path = usePathname();
  const [topic, setTopic] = useState<string | null>(p.initialTopic);
  const [group, setGroup] = useState<string | null>(null);
  const [players, setPlayers] = useState<"any" | "solo" | "multi">("any");
  const [length, setLength] = useState<"any" | "quick" | "long">("any");
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);
  const [query, setQuery] = useState("");

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return p.games.filter(
      (g) =>
        (!q || g.name.toLowerCase().includes(q) || g.blurb.toLowerCase().includes(q)) &&
        (!group || g.group === group) &&
        (players === "any" || (players === "multi" ? g.multiplayer : true)) &&
        (length === "any" || g.length === length),
    );
  }, [p.games, group, players, length, query]);

  return (
    <div className="mt-8">
      <div className="arena-panel space-y-3 p-4" role="group" aria-label="Filter games">
        <label className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 focus-within:ring-2 focus-within:ring-brand">
          <Glyph name="search" size={16} className="shrink-0 text-muted" />
          <span className="sr-only">Search games</span>
          <input
            type="search"
            name="game-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search games, e.g. tug, ledger, break-even"
            className="w-full bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
          />
        </label>
        <Row label="Level">
          {p.levels.map((l) => (
            <Chip key={l.id} on={p.level === l.id} onClick={() => router.replace(`${path}?level=${l.id}`, { scroll: false })}>
              {l.label}
            </Chip>
          ))}
        </Row>
        <Row label="Topic">
          <Chip on={!topic} onClick={() => setTopic(null)}>
            All topics
          </Chip>
          {p.topics.map((tp) => (
            <Chip key={tp.id} on={topic === tp.id} onClick={() => setTopic(tp.id)}>
              {tp.title}
            </Chip>
          ))}
        </Row>
        <Row label="Game type">
          <Chip on={!group} onClick={() => setGroup(null)}>
            All
          </Chip>
          {p.groups.map((g) => (
            <Chip key={g.id} on={group === g.id} onClick={() => setGroup(g.id)}>
              {g.label}
            </Chip>
          ))}
        </Row>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <Row label="Players">
            {(["any", "solo", "multi"] as const).map((x) => (
              <Chip key={x} on={players === x} onClick={() => setPlayers(x)}>
                {x === "any" ? "Any" : x === "solo" ? "Solo" : "With a friend"}
              </Chip>
            ))}
          </Row>
          <Row label="Length">
            {(["any", "quick", "long"] as const).map((x) => (
              <Chip key={x} on={length === x} onClick={() => setLength(x)}>
                {x === "any" ? "Any" : x === "quick" ? "Quick (1–3 min)" : "Long (5+ min)"}
              </Chip>
            ))}
          </Row>
          <Row label="Difficulty">
            <Chip on={!difficulty} onClick={() => setDifficulty(null)}>
              Mixed
            </Chip>
            {([1, 2, 3] as const).map((d) => (
              <Chip key={d} on={difficulty === d} onClick={() => setDifficulty(d)}>
                {DIFFICULTY_LABEL[d]}
              </Chip>
            ))}
          </Row>
        </div>
      </div>

      <p className="mt-5 text-sm text-muted" aria-live="polite">
        {shown.length} {shown.length === 1 ? "game" : "games"}
        {query.trim() && shown.length === 0 && <> · nothing matches “{query.trim()}”. Try another word or clear the filters.</>}
      </p>
      <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((g, i) => (
          <li key={g.id} className="rise-in" style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }}>
            <Cabinet g={g} href={playHref(g.id, { subject: p.subject, level: p.level, topic, difficulty })} friend={`/arena/multiplayer?game=${g.id}&subject=${p.subject}&level=${p.level}${topic ? `&topic=${topic}` : ""}`} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 w-20 shrink-0 text-xs font-semibold text-muted">{label}</span>
      {children}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className="arena-chip rounded-full border border-line bg-surface px-3 py-1 text-sm font-semibold text-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-bg">
      {children}
    </button>
  );
}

/** One game's arcade cabinet. note: a short reason it's shown (e.g. on the hub). */
export function Cabinet({ g, href, friend, note, heading: H = "h2" }: { g: CabinetGame; href: string; friend: string; note?: string; heading?: "h2" | "h3" }) {
  const tint = GAME_TINT[g.hue] ?? GAME_TINT.brand;
  return (
    <article className="arena-cabinet group relative flex h-full flex-col overflow-hidden rounded-[22px] bg-surface" style={{ ["--tint" as string]: tint }}>
      <div className="arena-cabinet-screen relative mx-3 mt-3 aspect-[16/8] overflow-hidden rounded-2xl">
        <GamePreview group={g.group} tint={tint} />
        {note && <span className="absolute top-2 left-2 max-w-[70%] truncate rounded-full bg-ink/85 px-2 py-0.5 text-xs font-semibold text-bg">{note}</span>}
        {g.best != null && (
          <span className="absolute top-2 right-2 flex items-center gap-1 rounded-full bg-surface/90 px-2 py-0.5 text-xs font-semibold text-ink tabular-nums">
            <Glyph name="trophy" size={13} /> Best {g.best.toLocaleString("en-GB")}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4 pt-3">
        <H className="font-display text-xl text-ink">{g.name}</H>
        <p className="mt-1 flex-1 text-sm text-muted">{g.blurb}</p>
        <p className="mt-3 flex flex-wrap gap-1.5 text-xs font-semibold text-muted">
          <span className="rounded-full bg-bg px-2 py-0.5">{g.length === "quick" ? "Quick" : "Long"}</span>
          {g.multiplayer && <span className="rounded-full bg-bg px-2 py-0.5">Solo or with a friend</span>}
          {g.generated && <span className="rounded-full bg-bg px-2 py-0.5">New numbers every round</span>}
        </p>
        <div className="mt-4 flex gap-2">
          {g.open ? (
            <>
              <Link href={href} data-cursor-label="Play" className="arena-btn flex flex-1 items-center justify-center gap-1.5 rounded-full py-2.5 font-display text-white" style={{ background: "var(--tint)" }}>
                <Glyph name="play" size={16} /> Play
              </Link>
              {g.multiplayer && (
                <Link href={friend} className="arena-btn flex items-center gap-1.5 rounded-full border-2 border-line px-3 py-2 font-display text-sm text-ink" aria-label={`Play ${g.name} with a friend`}>
                  <Glyph name="users" size={16} /> Friend
                </Link>
              )}
            </>
          ) : (
            <span className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-bg py-2.5 text-sm font-semibold text-muted">
              <Glyph name="lock" size={15} /> Opening soon
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

/** A small looping scene on each cabinet's screen; it plays on hover. */
export function GamePreview({ group, tint }: { group: string; tint: string }) {
  return (
    <svg viewBox="0 0 160 80" className="absolute inset-0 h-full w-full" aria-hidden="true" style={{ background: `color-mix(in oklab, ${tint} 14%, white)` }}>
      {group === "quick" && (
        <g>
          {[20, 62, 104].map((x, i) => (
            <rect key={x} className="arena-pv-card" style={{ animationDelay: `${i * 160}ms` }} x={x} y="18" width="36" height="46" rx="6" fill="#fff" stroke={tint} strokeWidth="2" />
          ))}
        </g>
      )}
      {group === "h2h" && (
        <g>
          <path d="M10 44h140" stroke="#8a6a3d" strokeWidth="3" />
          <g className="arena-pv-tug">
            <path d="M80 30v28" stroke={tint} strokeWidth="3" />
            <path d="M80 30l14 5-14 5" fill={tint} />
          </g>
          <path d="M60 22v44M100 22v44" stroke="#1b2340" strokeOpacity=".2" strokeDasharray="3 3" />
        </g>
      )}
      {group === "thinking" && (
        <g fill="none" strokeWidth="2.5" strokeLinecap="round">
          <path d="M20 66V12M20 66h124" stroke="#1b2340" strokeOpacity=".35" />
          <path d="M34 16l90 46" stroke="#1b2340" strokeOpacity=".5" />
          <path className="arena-pv-shift" d="M34 62l90-46" stroke={tint} />
        </g>
      )}
      {group === "story" && (
        <g>
          <rect x="58" y="12" width="44" height="56" rx="4" fill="#fff" stroke={tint} strokeWidth="2" />
          <rect className="arena-pv-door" x="62" y="16" width="36" height="52" rx="2" fill={tint} />
          <circle cx="92" cy="44" r="2" fill="#fff" />
        </g>
      )}
      {group === "exam" && (
        <g>
          <rect x="44" y="10" width="72" height="60" rx="4" fill="#fff" stroke="#1b2340" strokeOpacity=".2" />
          {[24, 38, 52].map((y, i) => (
            <path key={y} className="arena-pv-tick" style={{ animationDelay: `${i * 220}ms` }} d={`M54 ${y}l5 5 9-10`} fill="none" stroke={tint} strokeWidth="3" strokeLinecap="round" />
          ))}
          <path d="M74 24h32M74 38h32M74 52h24" stroke="#1b2340" strokeOpacity=".25" strokeWidth="3" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}
