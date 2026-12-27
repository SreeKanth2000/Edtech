import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { requireRole } from "@/lib/auth";
import { isSubject, LEVEL_LABEL, LEVELS, SUBJECT_LABEL } from "@/lib/arena/content";
import { playerDefaults, topicCounts } from "@/lib/arena/data";
import { GAMES, GROUP_LABEL, GROUPS } from "@/lib/arena/games";
import { PLAYABLE } from "@/lib/arena/playable";
import { playHref, readPlayParams } from "@/lib/arena/params";
import { isMastered } from "@/lib/arena/progress";
import Link from "next/link";
import { Glyph } from "@/components/arena/icons";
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
  const [topics, stats, topicStats] = await Promise.all([
    topicCounts(db, zone, p.level),
    db.select().from(t.arenaGameStats).where(and(eq(t.arenaGameStats.playerId, user.id))),
    db.select().from(t.arenaTopicStats).where(eq(t.arenaTopicStats.playerId, user.id)),
  ]);
  const byTopic = new Map(topicStats.map((x) => [x.topic, x]));
  const bossMin = GAMES.find((g) => g.id === "boss-battle")?.minItems ?? 12;
  // End-of-unit bosses: one per unit with enough questions to fight.
  const bosses = topics.filter((x) => x.count >= bossMin).map((x) => {
    const st = byTopic.get(x.id);
    return { ...x, correct: st?.correct ?? 0, total: st?.total ?? 0, crowned: st ? isMastered(st.correct, st.total) : false };
  });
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
      {bosses.length > 0 && (
        <section className="mt-12" aria-labelledby="boss-levels">
          <h2 id="boss-levels" className="font-display text-2xl text-ink">
            Boss levels
          </h2>
          <p className="text-sm text-muted">Every unit ends with a boss. Beat one to earn the Boss slayer badge; master the unit to wear its crown.</p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {bosses.map((b) => (
              <li key={b.id}>
                <Link href={playHref("boss-battle", { subject: zone, level: p.level, topic: b.id, mode: "boss" })} className="arena-panel lift flex items-center gap-3 p-4">
                  <span className={`grid size-12 shrink-0 place-items-center rounded-2xl ${b.crowned ? "arena-medal text-ink" : "bg-coral/15 text-coral"}`}>
                    <Glyph name={b.crowned ? "crown" : "dragon"} size={24} />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-display text-lg leading-tight text-ink">{b.title}</span>
                    <span className="block text-sm text-muted tabular-nums">{b.total ? `${b.correct} of ${b.total} right so far${b.crowned ? " · crowned" : ""}` : "Not tried yet"}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
