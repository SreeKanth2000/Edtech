import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { loadItems, playerDefaults } from "@/lib/arena/data";
import { gameById, GAMES } from "@/lib/arena/games";
import { PLAYABLE } from "@/lib/arena/playable";
import { playHref, readPlayParams } from "@/lib/arena/params";
import { PlayClient } from "@/components/arena/play-client";

const freshSeed = () => Math.random().toString(36).slice(2, 10);

export default async function PlayPage({ params, searchParams }: { params: Promise<{ game: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { game: id } = await params;
  const game = gameById.get(id);
  if (!game || !PLAYABLE.has(id)) notFound();
  const user = await requireRole("student");
  const db = getDb();
  const sp = await searchParams;
  const p = readPlayParams(sp, await playerDefaults(db, user.id));
  const subject = game.subjects.includes(p.subject) ? p.subject : game.subjects[0];
  const seed = (typeof sp.r === "string" && sp.r) || freshSeed();
  const mode = sp.mode === "boss" && game.id === "boss-battle" ? "boss" : "solo";

  const items = game.accepts.length
    ? await loadItems(db, { subject, level: p.level, topic: p.topic, types: game.accepts, only: game.only, difficulty: p.difficulty, seed, limit: 80 })
    : [];

  // "Next game": another open game in the same zone that plays this content.
  const others = GAMES.filter((g) => !g.hidden && g.id !== game.id && PLAYABLE.has(g.id) && g.subjects.includes(subject));
  const nextGame = others.find((g) => g.group === game.group) ?? others[0] ?? null;
  const base = { subject, level: p.level, topic: p.topic, difficulty: p.difficulty };

  return (
    <PlayClient
      key={seed}
      game={game}
      items={items}
      subject={subject}
      level={p.level}
      topic={p.topic}
      mode={mode}
      seed={seed}
      again={playHref(game.id, { ...base, mode: mode === "boss" ? "boss" : undefined, seed: freshSeed() })}
      next={nextGame ? { href: playHref(nextGame.id, base), name: nextGame.name } : null}
      back={`/arena/zone/${subject}`}
    />
  );
}
