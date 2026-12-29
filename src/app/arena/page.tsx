import Link from "next/link";
import { sql } from "drizzle-orm";
import { getDb, t } from "@/db";
import { requireRole } from "@/lib/auth";
import { analytics, dailyChallenge, playerDefaults } from "@/lib/arena/data";
import { openMissionCount } from "@/lib/arena/missions";
import { gameById, GAMES } from "@/lib/arena/games";
import { PLAYABLE } from "@/lib/arena/playable";
import { playHref } from "@/lib/arena/params";
import { SUBJECT_LABEL, SUBJECTS, type Subject } from "@/lib/arena/content";
import { featuredGames, type Featured } from "@/lib/arena/featured";
import { ZONE } from "@/lib/arena/zones";
import { Cabinet } from "@/components/arena/cabinets";
import { WorldMap } from "@/components/arena/world-map";
import { Glyph } from "@/components/arena/icons";

export default async function ArenaHub() {
  const user = await requireRole("student");
  const db = getDb();
  const def = await playerDefaults(db, user.id);
  // Missions waiting for this student (teacher-posted games).
  const [a, daily, missions, everyoneRows] = await Promise.all([
    analytics(db, user.id),
    dailyChallenge(db, user.id, def.subject, def.level),
    openMissionCount(db, user.id),
    db.select({ gameId: t.arenaGameStats.gameId, plays: sql<number>`sum(${t.arenaGameStats.plays})` }).from(t.arenaGameStats).groupBy(t.arenaGameStats.gameId),
  ]);
  const mine = Object.fromEntries(a.games.map((g) => [g.gameId, g.plays]));
  const everyone = Object.fromEntries(everyoneRows.map((r) => [r.gameId, Number(r.plays)]));
  const best = Object.fromEntries(a.games.map((g) => [g.gameId, g.best]));
  // One row per subject: three featured games (weak topic first, then most played), and More.
  const rows = SUBJECTS.map((subject) => {
    const weakRow = a.topics.filter((x) => x.subject === subject && x.total >= 5).sort((x, y) => x.accuracy - y.accuracy)[0];
    const weakTopic = weakRow && weakRow.accuracy < 0.7 ? { topic: weakRow.topic, title: weakRow.title } : null;
    return { subject, picks: featuredGames(subject, { mine, everyone, weak: weakTopic }) };
  });
  const level = def.level;
  const note = (f: Featured) => (f.reason === "weak" ? `For ${f.topicTitle}` : f.reason === "yours" ? "You play this most" : f.reason === "popular" ? "Most played" : null);
  const weak = a.weakest[0];
  const fix = weak ? GAMES.find((g) => !g.hidden && PLAYABLE.has(g.id) && g.subjects.includes(weak.subject as Subject) && g.accepts.length) : null;
  const last = a.recent.find((r) => !gameById.get(r.gameId)?.hidden);
  const lastGame = last ? gameById.get(last.gameId) : null;

  return (
    <div>
      <h1 className="sr-only">Brain Arena world map</h1>
      <p className="mb-4 font-display text-2xl text-ink sm:text-3xl">
        Welcome back, <span className="text-brand">{a.player.gamerTag}</span>
      </p>
      <WorldMap missions={missions} dailyDone={Boolean(daily.done)} />

      <ul className="mt-6 grid gap-3 md:grid-cols-3">
        <li>
          <Link href="/arena/daily" className="arena-panel lift flex h-full items-start gap-3 p-4">
            <Glyph name="shrine" size={28} className="mt-0.5 shrink-0 text-coral" />
            <span>
              <span className="block font-display text-lg text-ink">Daily challenge</span>
              <span className="block text-sm text-muted">
                {daily.done ? `Done today: ${daily.done.score.toLocaleString("en-GB")} points. Back tomorrow.` : `10 mixed ${SUBJECT_LABEL[def.subject]} questions, the same for everyone. 50 bonus XP.`}
              </span>
            </span>
          </Link>
        </li>
        {weak && fix ? (
          <li>
            <Link href={playHref(fix.id, { subject: weak.subject as Subject, level: def.level, topic: weak.topic })} className="arena-panel lift flex h-full items-start gap-3 p-4">
              <Glyph name="target" size={28} className="mt-0.5 shrink-0 text-brand" />
              <span>
                <span className="block font-display text-lg text-ink">Practise {weak.title}</span>
                <span className="block text-sm text-muted">
                  Your weakest topic right now ({Math.round(weak.accuracy * 100)}% right). Try {fix.name}.
                </span>
              </span>
            </Link>
          </li>
        ) : (
          <li className="arena-panel flex items-start gap-3 p-4">
            <Glyph name="compass" size={28} className="mt-0.5 shrink-0 text-brand" />
            <span>
              <span className="block font-display text-lg text-ink">Pick a zone</span>
              <span className="block text-sm text-muted">Play a few games and the arena will point you at the topics that need practice.</span>
            </span>
          </li>
        )}
        <li>
          {last && lastGame ? (
            <Link href={playHref(lastGame.id, { subject: last.subject as Subject, level: def.level, topic: last.topic })} className="arena-panel lift flex h-full items-start gap-3 p-4">
              <Glyph name="play" size={28} className="mt-0.5 shrink-0 text-mint" />
              <span>
                <span className="block font-display text-lg text-ink">Play {lastGame.name} again</span>
                <span className="block text-sm text-muted">
                  Last time: {last.score.toLocaleString("en-GB")} points, {last.correct} of {last.total} right.
                </span>
              </span>
            </Link>
          ) : (
            <Link href={`/arena/zone/${def.subject}`} className="arena-panel lift flex h-full items-start gap-3 p-4">
              <Glyph name="play" size={28} className="mt-0.5 shrink-0 text-mint" />
              <span>
                <span className="block font-display text-lg text-ink">Start in {SUBJECT_LABEL[def.subject]}</span>
                <span className="block text-sm text-muted">Your course is {SUBJECT_LABEL[def.subject]}, so its zone is a good first stop.</span>
              </span>
            </Link>
          )}
        </li>
      </ul>

      <div className="mt-10 space-y-10">
        {rows.map(({ subject, picks }) => {
          const z = ZONE[subject];
          return (
            <section key={subject} aria-labelledby={`row-${subject}`}>
              <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 id={`row-${subject}`} className="font-display text-2xl text-ink">
                    <span className="mr-2 inline-block size-3 rounded-full align-middle" style={{ background: z.tint }} aria-hidden="true" />
                    {z.name}
                  </h2>
                  <p className="text-sm text-muted">{SUBJECT_LABEL[subject]} games picked for you</p>
                </div>
                <Link href={`/arena/zone/${subject}`} className="arena-btn flex items-center gap-1.5 rounded-full border-2 border-line px-4 py-2 font-display text-sm text-ink">
                  More {SUBJECT_LABEL[subject]} games <Glyph name="more" size={16} />
                </Link>
              </div>
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {picks.map((f, i) => {
                  const g = gameById.get(f.gameId)!;
                  return (
                    <li key={f.gameId} className="rise-in" style={{ animationDelay: `${i * 50}ms` }}>
                      <Cabinet
                        heading="h3"
                        note={note(f) ?? undefined}
                        g={{ id: g.id, name: g.name, blurb: g.blurb, group: g.group, hue: g.hue, length: g.length, multiplayer: Boolean(g.multiplayer), accepts: g.accepts, generated: Boolean(g.generated), open: true, best: best[g.id] ?? null }}
                        href={playHref(g.id, { subject, level: subject === "accounting" && level === "ib" ? "alevel" : level, topic: f.topic })}
                        friend={`/arena/multiplayer?game=${g.id}&subject=${subject}&level=${level}${f.topic ? `&topic=${f.topic}` : ""}`}
                      />
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
