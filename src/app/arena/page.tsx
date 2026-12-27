import Link from "next/link";
import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { analytics, dailyChallenge, playerDefaults } from "@/lib/arena/data";
import { openMissionCount } from "@/lib/arena/missions";
import { gameById, GAMES } from "@/lib/arena/games";
import { PLAYABLE } from "@/lib/arena/playable";
import { playHref } from "@/lib/arena/params";
import { SUBJECT_LABEL, type Subject } from "@/lib/arena/content";
import { WorldMap } from "@/components/arena/world-map";
import { Glyph } from "@/components/arena/icons";

export default async function ArenaHub() {
  const user = await requireRole("student");
  const db = getDb();
  const def = await playerDefaults(db, user.id);
  // Missions waiting for this student (teacher-posted games).
  const [a, daily, missions] = await Promise.all([analytics(db, user.id), dailyChallenge(db, user.id, def.subject, def.level), openMissionCount(db, user.id)]);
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
    </div>
  );
}
