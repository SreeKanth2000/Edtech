import Link from "next/link";
import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { LEVEL_LABEL, LEVELS, SUBJECT_LABEL, SUBJECTS } from "@/lib/arena/content";
import { playerDefaults } from "@/lib/arena/data";
import { gameById, GAMES } from "@/lib/arena/games";
import { readPlayParams } from "@/lib/arena/params";
import { liveGame, myRooms } from "@/lib/arena/rooms";
import { roomSeconds } from "@/lib/arena/room-core";
import { topicsFor, topicTitle } from "@/lib/arena/topics";
import { Glyph } from "@/components/arena/icons";
import { CreateRoomForm } from "@/components/arena/create-room-form";

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default async function MultiplayerPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireRole("student");
  const db = getDb();
  const actor = { id: user.id, role: user.role };
  const sp = await searchParams;
  const p = readPlayParams(sp, await playerDefaults(db, user.id));
  const games = GAMES.filter((g) => liveGame(g.id)).map((g) => ({ id: g.id, name: g.name, blurb: g.blurb, group: g.group, hue: g.hue, subjects: g.subjects, seconds: roomSeconds(g.length) }));
  const wanted = typeof sp.game === "string" && liveGame(sp.game) ? sp.game : games[0]?.id ?? "";
  const topics = Object.fromEntries(SUBJECTS.map((s) => [s, Object.fromEntries(LEVELS.map((l) => [l, topicsFor(s, l).map((t) => ({ id: t.id, title: t.title }))]))]));
  const rooms = await myRooms(db, actor);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="text-center">
        <Glyph name="users" size={40} className="mx-auto text-coral" />
        <h1 className="mt-2 font-display text-4xl text-ink">
          Multiplayer <span className="accent-letter text-coral">A</span>rena
        </h1>
        <p className="mx-auto mt-2 max-w-xl text-pretty text-muted">
          Pick a game, send the invite link to a friend, and play the same questions live on a shared clock. Wins count towards your gamer profile.
        </p>
      </header>

      <CreateRoomForm
        games={games}
        topics={topics}
        initial={{ gameId: wanted, subject: p.subject, level: p.level, topic: p.topic }}
        subjects={SUBJECTS.map((s) => ({ id: s, label: SUBJECT_LABEL[s] }))}
        levels={LEVELS.map((l) => ({ id: l, label: LEVEL_LABEL[l] }))}
      />

      {rooms.length > 0 && (
        <section className="arena-panel p-5 sm:p-6">
          <h2 className="font-display text-2xl text-ink">Your recent games</h2>
          <ul className="mt-3 divide-y divide-line">
            {rooms.map((r) => {
              const g = gameById.get(r.gameId);
              const subject = SUBJECT_LABEL[r.subject as keyof typeof SUBJECT_LABEL] ?? r.subject;
              const level = LEVEL_LABEL[r.level as keyof typeof LEVEL_LABEL] ?? r.level;
              return (
                <li key={r.code} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">
                      {g?.name ?? r.gameId} · {subject} · {level} · {r.topic ? topicTitle(r.topic) : "Mixed topics"}
                    </p>
                    <p className="text-sm text-muted">
                      {r.hosting ? (r.hasFriend ? "You invited a friend" : "Waiting for a friend") : "A friend invited you"} · {DATE.format(r.createdAt)}
                    </p>
                  </div>
                  {r.live ? (
                    <Link href={`/arena/room/${r.code}`} prefetch={false} className="arena-btn rounded-full bg-brand px-5 py-2 font-display text-white">
                      Open game
                    </Link>
                  ) : (
                    <span className="rounded-full bg-bg px-3 py-1 text-sm text-muted">Expired</span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <p className="text-center text-sm text-muted">
        Don&apos;t want invites? Turn them off in your <Link href="/arena/profile" className="font-semibold text-brand-strong underline-offset-2 hover:underline">Gamer profile</Link>.
      </p>
    </div>
  );
}
