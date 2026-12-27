import Link from "next/link";
import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { leaderboard } from "@/lib/arena/data";
import { isSubject, SUBJECT_LABEL, SUBJECTS } from "@/lib/arena/content";
import { AvatarArt } from "@/components/arena/avatar";
import { Glyph } from "@/components/arena/icons";

/** This week's top players by score. Only gamer tags show; real names never do. */
export default async function LeaderboardPage({ searchParams }: { searchParams: Promise<{ subject?: string }> }) {
  const user = await requireRole("student");
  const sp = await searchParams;
  const subject = isSubject(sp.subject) ? sp.subject : null;
  const b = await leaderboard(getDb(), user.id, { subject });
  return (
    <div className="mx-auto max-w-2xl">
      <header className="text-center">
        <Glyph name="tower" size={44} className="mx-auto text-brand" />
        <h1 className="mt-2 font-display text-4xl text-ink">Leaderboard Tower</h1>
        <p className="mt-1 text-muted">This week&apos;s total score, from Monday. Players show by gamer tag only.</p>
      </header>
      <nav className="mt-5 flex flex-wrap justify-center gap-1.5" aria-label="Leaderboard subject">
        {[null, ...SUBJECTS].map((s) => (
          <Link key={s ?? "all"} href={s ? `/arena/leaderboard?subject=${s}` : "/arena/leaderboard"} aria-current={subject === s ? "page" : undefined} className="rounded-full border border-line bg-surface px-3 py-1 text-sm font-semibold text-ink aria-[current=page]:bg-ink aria-[current=page]:text-white">
            {s ? SUBJECT_LABEL[s] : "All subjects"}
          </Link>
        ))}
      </nav>
      {b.top.length ? (
        <ol className="mt-6 space-y-2">
          {b.top.map((r, i) => (
            <li key={r.rank} className={`arena-panel rise-in flex items-center gap-3 px-4 py-2.5 ${r.me ? "ring-2 ring-brand" : ""}`} style={{ animationDelay: `${i * 35}ms` }}>
              <span className={`grid size-8 shrink-0 place-items-center rounded-full font-display tabular-nums ${r.rank <= 3 ? "arena-medal text-ink" : "bg-bg text-muted"}`}>{r.rank}</span>
              <AvatarArt avatar={r.avatar} size={34} />
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">
                {r.tag}
                {r.me && <span className="ml-2 text-xs text-brand">You</span>}
              </span>
              <span className="text-xs text-muted tabular-nums">{r.games} games</span>
              <span className="w-20 text-right font-display tabular-nums text-ink">{r.score.toLocaleString("en-GB")}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="arena-panel mt-6 p-6 text-center text-muted">No scores yet this week. Play a game to take the top spot.</p>
      )}
      {b.mine && !b.top.some((r) => r.me) && (
        <p className="arena-panel mt-4 p-4 text-center text-sm text-ink">
          You&apos;re number {b.mine.rank} of {b.players} with {b.mine.score.toLocaleString("en-GB")} points.
        </p>
      )}
    </div>
  );
}
