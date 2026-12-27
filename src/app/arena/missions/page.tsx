import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { gameById } from "@/lib/arena/games";
import { studentMissions, type MissionRow } from "@/lib/arena/missions";
import { Glyph } from "@/components/arena/icons";

export const metadata: Metadata = { title: "Missions Board" };

const when = (d: Date | null) => (d ? d.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "no close time");

const HUE: Record<string, string> = { brand: "bg-brand/12 text-brand-strong", coral: "bg-coral/15 text-ink", mint: "bg-mint/20 text-ink", accent: "bg-accent/25 text-ink" };

/** Missions Board: games teachers posted for the student's batches, grouped by course. */
export default async function MissionsPage() {
  const user = await requireRole("student");
  const missions = await studentMissions(getDb(), user.id);
  const open = missions.filter((m) => m.state === "open" && m.played < m.allowed);
  const rest = missions.filter((m) => !open.includes(m));

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <header className="text-center">
        <Glyph name="scroll" size={40} className="mx-auto text-accent" />
        <h1 className="mt-2 font-display text-4xl text-ink">
          <span className="accent-letter">M</span>issions Board
        </h1>
        <p className="mx-auto mt-2 max-w-lg text-pretty text-muted">Games your teachers set for your batch. Your mark goes to Assignments, and the XP to your gamer profile.</p>
      </header>

      {missions.length === 0 && (
        <section className="arena-panel mx-auto max-w-xl p-8 text-center">
          <p className="font-display text-2xl text-ink">No missions yet</p>
          <p className="mt-2 text-muted">When a teacher posts a game for your batch, it appears here and in Assignments.</p>
          <Link href="/arena" className="arena-btn mt-5 inline-flex rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
            Explore the world
          </Link>
        </section>
      )}

      {open.length > 0 && <MissionList heading="Open now" rows={open} live />}
      {rest.length > 0 && <MissionList heading="Played, upcoming and closed" rows={rest} />}
    </div>
  );
}

function MissionList({ heading, rows, live = false }: { heading: string; rows: MissionRow[]; live?: boolean }) {
  return (
    <section className="space-y-3">
      <h2 className="font-display text-2xl text-ink">{heading}</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {rows.map((m, i) => (
          <li key={m.id} className="arena-panel lift rise-in flex flex-col gap-3 p-5" style={{ animationDelay: `${Math.min(i, 6) * 60}ms` }}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-muted">{m.courseTitle}</p>
                <h3 className="font-display text-xl leading-tight text-ink">{m.title}</h3>
              </div>
              {live && m.played === 0 && <span className="shrink-0 rounded-full bg-coral px-2.5 py-0.5 text-xs font-bold text-white">New</span>}
            </div>
            <p className="text-sm text-muted">
              {m.state === "upcoming" ? `Opens ${when(m.opensAt)}` : m.state === "closed" ? `Closed ${when(m.closesAt)}` : `Closes ${when(m.closesAt)}`}
              {" · "}
              {m.played >= m.allowed ? "Played" : m.allowed > 1 ? `${m.allowed - m.played} of ${m.allowed} attempts left` : "One attempt"}
            </p>
            {live ? (
              <div className="flex flex-wrap gap-2">
                {m.games.map((g) => {
                  const game = gameById.get(g);
                  if (!game) return null;
                  return (
                    <Link key={g} prefetch={false} href={`/arena/mission/${m.id}?game=${g}`} className={`arena-chip inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-semibold ${HUE[game.hue] ?? HUE.brand}`}>
                      <Glyph name="play" size={14} /> {game.name}
                    </Link>
                  );
                })}
              </div>
            ) : (
              <Link href="/learn/assignments" className="text-sm font-semibold text-brand-strong hover:underline">
                See it in Assignments
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
