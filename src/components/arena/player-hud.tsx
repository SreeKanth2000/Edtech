"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Hud } from "@/lib/arena/data";
import { AvatarArt } from "./avatar";
import { Glyph } from "./icons";

type Totals = { xp: number; coins: number; totalScore: number; streak: number; level: number; into: number; need: number };

/** Animates a number from where it is to its new value. */
function useTween(target: number, ms = 700) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    if (start === target) return;
    const dur = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms;
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = dur ? Math.min(1, (t - t0) / dur) : 1;
      const x = Math.round(start + (target - start) * (1 - Math.pow(1 - k, 3)));
      setV(x);
      from.current = x;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

/**
 * The player HUD on every arena page: avatar, level and XP bar, total score, coins, streak and
 * mission alerts. Rounds announce new totals with an "arena:hud" event and the meters count up live.
 */
export function PlayerHud({ initial, missions }: { initial: Hud; missions: number }) {
  const [t, setT] = useState<Totals>(initial);
  const [bump, setBump] = useState(0);
  useEffect(() => {
    const on = (e: Event) => {
      setT((x) => ({ ...x, ...(e as CustomEvent<Totals>).detail }));
      setBump((b) => b + 1);
    };
    window.addEventListener("arena:hud", on);
    return () => window.removeEventListener("arena:hud", on);
  }, []);
  const score = useTween(t.totalScore);
  const coins = useTween(t.coins);
  const into = useTween(t.into);
  const pct = Math.min(100, (into / Math.max(1, t.need)) * 100);

  return (
    <div className="flex min-w-0 items-center gap-3 sm:gap-4">
      <Link href="/arena/profile" className="flex shrink-0 items-center gap-2 rounded-full pr-1 focus-visible:outline-2" aria-label={`Your gamer profile, ${initial.gamerTag}`}>
        <span className="arena-avatar-ring grid size-10 place-items-center rounded-full bg-surface">
          <AvatarArt avatar={initial.avatar} size={34} />
        </span>
      </Link>
      <div className="min-w-0 flex-1 sm:w-44 sm:flex-none" data-hud="xp">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span key={`l${t.level}`} className="arena-pop font-display text-sm text-ink">
            Level {t.level}
          </span>
          <span className="tabular-nums text-muted">
            {into}/{t.need} XP
          </span>
        </div>
        <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-bg" role="progressbar" aria-label="XP to next level" aria-valuemin={0} aria-valuemax={t.need} aria-valuenow={into}>
          <div className="arena-xp h-full rounded-full" style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
      </div>
      <Meter glyph="target" label="Total score" value={score.toLocaleString("en-GB")} className="hidden md:flex" />
      <Meter glyph="coin" label="Coins" value={coins.toLocaleString("en-GB")} hud="coins" bump={bump} />
      <Meter glyph="flame" label="Day streak" value={String(t.streak)} hot={t.streak > 0} />
      <Link href="/arena/missions" className="relative grid size-9 shrink-0 place-items-center rounded-full text-ink hover:bg-bg" aria-label={missions ? `${missions} missions waiting` : "Missions"}>
        <Glyph name="bell" />
        {missions > 0 && <span className="absolute -top-0.5 -right-0.5 grid min-w-5 place-items-center rounded-full bg-coral px-1 text-[11px] font-bold text-white tabular-nums">{missions}</span>}
      </Link>
    </div>
  );
}

function Meter({ glyph, label, value, hud, hot, bump, className = "" }: { glyph: string; label: string; value: string; hud?: string; hot?: boolean; bump?: number; className?: string }) {
  return (
    <div className={`flex shrink-0 items-center gap-1.5 ${className}`} data-hud={hud} title={label}>
      <Glyph name={glyph} size={18} className={glyph === "coin" ? "fill-accent text-ink" : hot ? "fill-coral text-coral" : "text-muted"} />
      <span key={bump} className={`font-display tabular-nums text-ink ${bump ? "arena-pop" : ""}`}>
        <span className="sr-only">{label}: </span>
        {value}
      </span>
    </div>
  );
}
