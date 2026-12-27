import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { analytics } from "@/lib/arena/data";
import { MASTERY } from "@/lib/arena/progress";
import { SUBJECT_LABEL, type Subject } from "@/lib/arena/content";
import { Glyph } from "@/components/arena/icons";

const when = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Trophy Hall: every badge (earned ones lit), plus mastered topics as chapter crowns. */
export default async function TrophiesPage() {
  const user = await requireRole("student");
  const a = await analytics(getDb(), user.id);
  const earned = new Map(a.badges.map((b) => [b.id, b.at]));
  const mastered = a.topics.filter((tp) => tp.mastered);
  return (
    <div className="space-y-8">
      <header className="text-center">
        <Glyph name="trophy" size={44} className="mx-auto text-accent" />
        <h1 className="mt-2 font-display text-4xl text-ink">Trophy Hall</h1>
        <p className="mt-1 text-muted">
          {earned.size} of {a.allBadges.length} badges earned · {mastered.length} {mastered.length === 1 ? "topic" : "topics"} mastered
        </p>
      </header>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {a.allBadges.map((b, i) => {
          const at = earned.get(b.id);
          return (
            <li key={b.id} className={`arena-panel rise-in flex items-center gap-4 p-4 ${at ? "" : "opacity-60"}`} style={{ animationDelay: `${i * 35}ms` }}>
              <span className={`grid size-14 shrink-0 place-items-center rounded-2xl ${at ? "arena-medal text-ink" : "bg-bg text-muted"}`}>
                <Glyph name={at ? b.icon : "lock"} size={28} />
              </span>
              <span>
                <span className="block font-display text-lg text-ink">{b.name}</span>
                <span className="block text-sm text-muted">{b.how}</span>
                {at && <span className="block text-xs font-semibold text-ink">Earned {when(at)}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <section>
        <h2 className="font-display text-2xl text-ink">Chapter crowns</h2>
        <p className="text-sm text-muted">
          Master a topic with {MASTERY.answers} answers at {MASTERY.accuracy * 100}% or better. End-of-unit boss wins count toward the Boss slayer badge.
        </p>
        {mastered.length ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {mastered.map((tp) => (
              <li key={tp.topic} className="flex items-center gap-2 rounded-full bg-accent/30 px-3 py-1.5 text-sm font-semibold text-ink">
                <Glyph name="crown" size={16} /> {tp.title} · {SUBJECT_LABEL[tp.subject as Subject]}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-2xl bg-surface p-4 text-sm text-muted">No crowns yet. Your closest: {a.strongest[0] ? `${a.strongest[0].title} (${a.strongest[0].correct} of ${a.strongest[0].total} right)` : "play a few games to find out"}.</p>
        )}
      </section>
    </div>
  );
}
