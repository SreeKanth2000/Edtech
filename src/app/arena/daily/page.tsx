import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { dailyChallenge, playerDefaults } from "@/lib/arena/data";
import { gameById } from "@/lib/arena/games";
import { LEVEL_LABEL, SUBJECT_LABEL } from "@/lib/arena/content";
import { readPlayParams } from "@/lib/arena/params";
import { PlayClient } from "@/components/arena/play-client";
import { Glyph } from "@/components/arena/icons";

/** The daily shrine: the same ten questions for everyone on a subject and level, once a day for the bonus. */
export default async function DailyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireRole("student");
  const db = getDb();
  const p = readPlayParams(await searchParams, await playerDefaults(db, user.id));
  const d = await dailyChallenge(db, user.id, p.subject, p.level);
  const game = gameById.get("daily-challenge")!;

  if (d.done)
    return (
      <section className="arena-panel mx-auto max-w-xl p-8 text-center">
        <Glyph name="shrine" size={40} className="mx-auto text-coral" />
        <h1 className="mt-3 font-display text-3xl text-ink">Today&apos;s challenge is done</h1>
        <p className="mt-2 text-muted">
          You scored {d.done.score.toLocaleString("en-GB")} on {SUBJECT_LABEL[p.subject]} ({LEVEL_LABEL[p.level]}). A new challenge opens tomorrow.
        </p>
      </section>
    );

  return (
    <div>
      <p className="mb-4 text-center text-sm font-semibold text-muted">
        Daily challenge · {SUBJECT_LABEL[p.subject]} · {LEVEL_LABEL[p.level]} · {d.day}
      </p>
      <PlayClient game={game} items={d.items} subject={p.subject} level={p.level} topic={null} mode="daily" seed={`daily-${d.day}`} again="/arena/daily" next={null} back="/arena" />
    </div>
  );
}
