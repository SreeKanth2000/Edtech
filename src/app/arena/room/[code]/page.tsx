import Link from "next/link";
import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { ArenaError } from "@/lib/arena/data";
import { LEVEL_LABEL, SUBJECT_LABEL } from "@/lib/arena/content";
import { roomView } from "@/lib/arena/rooms";
import { topicTitle } from "@/lib/arena/topics";
import { RoomClient } from "@/components/arena/room-client";

/** A live game with a friend: lobby, countdown, play and rematches all happen here. */
export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const user = await requireRole("student");
  let view: Awaited<ReturnType<typeof roomView>> | null = null;
  let problem = "";
  try {
    view = await roomView(getDb(), { id: user.id, role: user.role }, code.toUpperCase());
  } catch (e) {
    problem = e instanceof ArenaError ? e.message : "Couldn't open this game. Try again.";
  }

  if (!view) {
    return (
      <section className="arena-panel mx-auto max-w-xl p-8 text-center">
        <h1 className="font-display text-2xl text-ink">Couldn&apos;t open this game</h1>
        <p className="mt-2 text-muted">{problem}</p>
        <Link href="/arena/multiplayer" className="arena-btn mt-5 inline-flex rounded-full bg-brand px-6 py-3 font-display text-white">
          Back to Multiplayer
        </Link>
      </section>
    );
  }

  const context = [SUBJECT_LABEL[view.subject], LEVEL_LABEL[view.level], view.topic ? topicTitle(view.topic) : "Mixed topics"].join(" · ");
  return (
    <RoomClient
      view={{ code: view.code, me: user.id, game: view.game, subject: view.subject, level: view.level, topic: view.topic, context, seconds: view.seconds }}
    />
  );
}
