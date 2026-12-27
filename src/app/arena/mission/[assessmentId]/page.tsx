import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb, t } from "@/db";
import { eq } from "drizzle-orm";
import { requireRole } from "@/lib/auth";
import { gameById } from "@/lib/arena/games";
import { MissionClient } from "@/components/arena/mission-client";

export const metadata: Metadata = { title: "Mission" };

/** Plays one game of a teacher's mission; the answers stay on the server. */
export default async function MissionPage({ params, searchParams }: { params: Promise<{ assessmentId: string }>; searchParams: Promise<{ game?: string; r?: string }> }) {
  const { assessmentId } = await params;
  const { game: gameId, r } = await searchParams;
  await requireRole("student");
  const db = getDb();
  const a = await db
    .select({ games: t.assessments.games, course: t.courses.title })
    .from(t.assessments)
    .innerJoin(t.courses, eq(t.courses.id, t.assessments.courseId))
    .where(eq(t.assessments.id, assessmentId))
    .get();
  if (!a || !a.games.length) notFound();
  const game = gameById.get(gameId && a.games.includes(gameId) ? gameId : a.games[0]);
  if (!game) notFound();

  // The round itself starts in the browser, so refreshing this page never starts one.
  return <MissionClient key={`${assessmentId}-${game.id}-${r ?? ""}`} assessmentId={assessmentId} game={game} course={a.course} />;
}
