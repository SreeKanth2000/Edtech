import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { canPlayArena } from "@/lib/permissions";
import { ensureArenaContent, hud } from "@/lib/arena/data";
import { openMissionCount } from "@/lib/arena/missions";
import { ArenaEnter } from "@/components/arena/portal";
import { PlayerHud } from "@/components/arena/player-hud";
import { ArenaNav } from "@/components/arena/arena-nav";
import { Glyph } from "@/components/arena/icons";
import { TimeZoneProvider } from "@/components/time-zone";
import { viewerTimeZone } from "@/lib/viewer-tz";
import { PageTransition } from "@/components/page-transition";

export const metadata: Metadata = { title: "Brain Arena" };

export default async function ArenaLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole("student");
  if (!canPlayArena({ id: user.id, role: user.role })) {
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <h1 className="font-display text-3xl text-ink">Brain Arena is for students</h1>
          <p className="mt-2 text-muted">Teachers post games to their batches from the course page.</p>
        </div>
      </main>
    );
  }
  const db = getDb();
  await ensureArenaContent(db);
  // Missions open now and not yet played: the HUD bell and the nav badge.
  const [h, missions] = await Promise.all([hud(db, user.id), openMissionCount(db, user.id)]);

  return (
    <ArenaEnter>
      <header className="glass-panel sticky top-0 z-40 border-b border-line/70">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 sm:gap-5">
          <Link href="/learn" className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-bg hover:text-ink" aria-label="Back to your dashboard">
            <Glyph name="back" />
          </Link>
          <Link href="/arena" className="hidden shrink-0 font-display text-xl text-ink sm:block">
            Brain <span className="accent-letter text-brand">A</span>rena
          </Link>
          <div className="ml-auto min-w-0 flex-1 sm:flex-none">
            <PlayerHud initial={h} missions={missions} />
          </div>
        </div>
        <ArenaNav missions={missions} />
      </header>
      <main data-arena className="mx-auto max-w-6xl px-4 pt-6 pb-16">
        <PageTransition>
          <TimeZoneProvider tz={await viewerTimeZone()}>{children}</TimeZoneProvider>
        </PageTransition>
      </main>
    </ArenaEnter>
  );
}
