import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { requireRole } from "@/lib/auth";
import { isSubject, LEVEL_LABEL, LEVELS, SUBJECT_LABEL } from "@/lib/arena/content";
import { playerDefaults, topicCounts } from "@/lib/arena/data";
import { GAMES, GROUP_LABEL, GROUPS } from "@/lib/arena/games";
import { PLAYABLE } from "@/lib/arena/playable";
import { readPlayParams } from "@/lib/arena/params";
import { Cabinets } from "@/components/arena/cabinets";
import { IslandArt } from "@/components/arena/world-map";

const ZONE = {
  economics: { name: "Economics City", kind: "city", tint: "#2f80ff", line: "Markets, the central bank and the factories. Every game here runs on economics." },
  business: { name: "Business Tower", kind: "tower", tint: "#ff6b5e", line: "Offices, the launch pad and the shop floor. Play your way through business." },
  accounting: { name: "Accounting Vault", kind: "vault", tint: "#3dd6a3", line: "Ledgers, safes and coin stacks. Make the numbers balance." },
} as const;

export default async function ZonePage({ params, searchParams }: { params: Promise<{ zone: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { zone } = await params;
  if (!isSubject(zone)) notFound();
  const user = await requireRole("student");
  const db = getDb();
  const sp = await searchParams;
  const p = readPlayParams({ ...sp, subject: zone }, await playerDefaults(db, user.id));
  const [topics, stats] = await Promise.all([
    topicCounts(db, zone, p.level),
    db.select().from(t.arenaGameStats).where(and(eq(t.arenaGameStats.playerId, user.id))),
  ]);
  const best = Object.fromEntries(stats.map((s) => [s.gameId, s.bestScore]));
  const z = ZONE[zone];
  const games = GAMES.filter((g) => !g.hidden && g.subjects.includes(zone)).map((g) => ({
    id: g.id,
    name: g.name,
    blurb: g.blurb,
    group: g.group,
    hue: g.hue,
    length: g.length,
    multiplayer: Boolean(g.multiplayer),
    accepts: g.accepts,
    generated: Boolean(g.generated),
    open: PLAYABLE.has(g.id),
    best: best[g.id] ?? null,
  }));

  return (
    <div>
      <section className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
        <div className="w-36 shrink-0 sm:w-44">
          <IslandArt kind={z.kind} tint={z.tint} />
        </div>
        <div>
          <p className="text-sm font-semibold text-muted">{SUBJECT_LABEL[zone]} zone</p>
          <h1 className="font-display text-4xl text-ink sm:text-5xl">{z.name}</h1>
          <p className="mt-2 max-w-xl text-muted">{z.line}</p>
        </div>
      </section>
      <Cabinets
        subject={zone}
        games={games}
        topics={topics.filter((x) => x.count > 0)}
        level={p.level}
        levels={LEVELS.filter((l) => zone !== "accounting" || l !== "ib").map((l) => ({ id: l, label: LEVEL_LABEL[l] }))}
        groups={GROUPS.map((g) => ({ id: g, label: GROUP_LABEL[g] }))}
        initialTopic={p.topic}
      />
    </div>
  );
}
