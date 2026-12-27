import Link from "next/link";
import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { analytics, playerDefaults } from "@/lib/arena/data";
import { dayKey, AVATAR_ITEMS } from "@/lib/arena/progress";
import { gameById, GAMES } from "@/lib/arena/games";
import { PLAYABLE } from "@/lib/arena/playable";
import { playHref } from "@/lib/arena/params";
import { SUBJECT_LABEL, type Subject } from "@/lib/arena/content";
import { topicTitle } from "@/lib/arena/topics";
import { AvatarArt } from "@/components/arena/avatar";
import { Bars, StreakCalendar, SUBJECT_COLOR, XpChart } from "@/components/arena/charts";
import { AvatarEditor, InviteToggle } from "@/components/arena/profile-controls";
import { Glyph } from "@/components/arena/icons";

const pct = (v: number) => `${Math.round(v * 100)}%`;
const MODE: Record<string, string> = { solo: "Solo", multi: "With a friend", mission: "Teacher mission", daily: "Daily challenge", boss: "Boss level" };

export default async function ProfilePage() {
  const user = await requireRole("student");
  const db = getDb();
  const [a, def] = await Promise.all([analytics(db, user.id), playerDefaults(db, user.id)]);
  const p = a.player;
  const have = new Set(a.badges.map((b) => b.id));
  const played = new Map(a.xpSeries.map((d) => [d.day, d.games]));
  const minutes = Math.round(p.timePlayedMs / 60_000);

  return (
    <div className="space-y-6">
      <section className="arena-panel flex flex-col items-center gap-5 p-6 sm:flex-row">
        <span className="arena-avatar-ring grid size-28 shrink-0 place-items-center rounded-full bg-bg">
          <AvatarArt avatar={p.avatar} size={96} />
        </span>
        <div className="text-center sm:text-left">
          <p className="text-sm font-semibold text-muted">Gamer profile</p>
          <h1 className="font-display text-4xl text-ink">{p.gamerTag}</h1>
          <p className="mt-1 text-sm text-muted">Your gamer tag is what other players see. Your real name stays private.</p>
          <div className="mt-3 max-w-sm">
            <div className="flex justify-between text-sm">
              <span className="font-display text-ink">Level {p.level}</span>
              <span className="tabular-nums text-muted">
                {p.into} of {p.need} XP to level {p.level + 1}
              </span>
            </div>
            <div className="mt-1 h-3 overflow-hidden rounded-full bg-bg">
              <div className="arena-xp h-full rounded-full" style={{ transform: `scaleX(${p.into / p.need})` }} />
            </div>
          </div>
        </div>
      </section>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Tile label="Lifetime XP" value={p.xp.toLocaleString("en-GB")} />
        <Tile label="Total score" value={p.totalScore.toLocaleString("en-GB")} />
        <Tile label="Coins" value={p.coins.toLocaleString("en-GB")} />
        <Tile label="Games played" value={p.gamesPlayed.toLocaleString("en-GB")} />
        <Tile label="Time played" value={minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`} />
        <Tile label="Day streak" value={`${p.streak} (best ${p.bestStreak})`} />
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="XP over time" sub="Lifetime XP at the end of each day you played, last 90 days">
          <XpChart points={a.xpSeries} />
        </Card>
        <Card title="Streak calendar" sub="The last twelve weeks">
          <StreakCalendar days={played} today={dayKey(new Date())} />
        </Card>
        <Card title="Accuracy by subject" sub="Share of answers right, all games">
          {a.bySubject.some((s) => s.total) ? (
            <Bars
              max={1}
              percent
              rows={a.bySubject.filter((s) => s.total).map((s) => ({ label: SUBJECT_LABEL[s.subject], value: s.accuracy, color: SUBJECT_COLOR[s.subject], note: `${SUBJECT_LABEL[s.subject]}: ${s.correct} of ${s.total} right` }))}
            />
          ) : (
            <Empty />
          )}
        </Card>
        <Card title="Best score per game" sub="Your personal best in each game you've played">
          {a.games.length ? <Bars rows={a.games.slice(0, 10).map((g) => ({ label: gameById.get(g.gameId)?.name ?? g.gameId, value: g.best, note: `${gameById.get(g.gameId)?.name}: best ${g.best}, played ${g.plays} times` }))} /> : <Empty />}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Strongest topics" sub="At least five answers">
          <TopicList rows={a.strongest} level={def.level} empty="Play more to see your strongest topics." />
        </Card>
        <Card title="Topics to practise" sub="Your lowest accuracy, with a game to fix it">
          <TopicList rows={a.weakest} level={def.level} suggest empty="No weak topics yet. Keep playing." />
        </Card>
      </div>

      {a.topics.length > 0 && (
        <Card title="Accuracy by topic" sub="Every topic you've answered">
          <Bars max={1} percent rows={a.topics.map((tp) => ({ label: tp.title, value: tp.accuracy, color: SUBJECT_COLOR[tp.subject], note: `${tp.title} (${SUBJECT_LABEL[tp.subject as Subject]}): ${tp.correct} of ${tp.total} right${tp.mastered ? ", mastered" : ""}` }))} />
        </Card>
      )}

      <Card title="Recent games" sub="Your last twelve rounds">
        {a.recent.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Game</th>
                  <th className="py-2 pr-3 font-semibold">Subject and topic</th>
                  <th className="py-2 pr-3 font-semibold">Mode</th>
                  <th className="py-2 pr-3 text-right font-semibold">Score</th>
                  <th className="py-2 pr-3 text-right font-semibold">Right</th>
                  <th className="py-2 text-right font-semibold">XP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {a.recent.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3 font-semibold text-ink">{gameById.get(r.gameId)?.name ?? r.gameId}</td>
                    <td className="py-2 pr-3 text-muted">
                      {SUBJECT_LABEL[r.subject as Subject] ?? r.subject}
                      {r.topic ? ` · ${topicTitle(r.topic)}` : ""}
                    </td>
                    <td className="py-2 pr-3 text-muted">{MODE[r.mode] ?? r.mode}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{r.score.toLocaleString("en-GB")}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {r.correct}/{r.total}
                    </td>
                    <td className="py-2 text-right tabular-nums">+{r.xp}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty />
        )}
      </Card>

      <Card title="Badges" sub={`${have.size} of ${a.allBadges.length} earned`} action={<Link href="/arena/trophies" className="text-sm font-semibold text-brand">Trophy hall</Link>}>
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-7">
          {a.allBadges.map((b) => (
            <li key={b.id} className={`grid place-items-center gap-1 rounded-2xl p-3 text-center ${have.has(b.id) ? "bg-accent/25 text-ink" : "bg-bg text-muted opacity-60"}`} title={b.how}>
              <Glyph name={b.icon} size={26} />
              <span className="text-xs font-semibold">{b.name}</span>
            </li>
          ))}
        </ul>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card title="Your avatar" sub="Unlock more by levelling up, or buy them with coins">
          <AvatarEditor avatar={p.avatar} level={p.level} coins={p.coins} owned={p.owned} items={AVATAR_ITEMS} />
        </Card>
        <Card title="Invites" sub="Who can challenge you">
          <InviteToggle blocked={p.blockInvites} />
        </Card>
      </div>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="arena-panel p-4">
      <dd className="font-display text-2xl tabular-nums text-ink">{value}</dd>
      <dt className="text-xs font-semibold text-muted">{label}</dt>
    </div>
  );
}

function Card({ title, sub, action, children }: { title: string; sub?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="arena-panel p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-ink">{title}</h2>
          {sub && <p className="text-sm text-muted">{sub}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Empty() {
  return <p className="rounded-2xl bg-bg p-4 text-sm text-muted">Nothing here yet. Play a game and it fills in.</p>;
}

function TopicList({ rows, level, suggest, empty }: { rows: { topic: string; title: string; subject: string; accuracy: number; correct: number; total: number }[]; level: string; suggest?: boolean; empty: string }) {
  if (!rows.length) return <p className="rounded-2xl bg-bg p-4 text-sm text-muted">{empty}</p>;
  return (
    <ul className="space-y-2">
      {rows.map((r) => {
        const g = suggest ? GAMES.find((x) => !x.hidden && PLAYABLE.has(x.id) && x.subjects.includes(r.subject as Subject) && x.accepts.length) : null;
        return (
          <li key={r.topic} className="flex items-center gap-3 rounded-2xl bg-bg p-3">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-ink">{r.title}</span>
              <span className="block text-xs text-muted">
                {SUBJECT_LABEL[r.subject as Subject]} · {r.correct} of {r.total} right ({pct(r.accuracy)})
              </span>
            </span>
            {g && (
              <Link href={playHref(g.id, { subject: r.subject as Subject, level: level as never, topic: r.topic })} className="arena-btn rounded-full bg-brand px-3 py-1.5 text-sm font-semibold text-white">
                Play {g.name}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
