"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Item } from "@/lib/arena/content";
import type { Game } from "@/lib/arena/games";
import { missionCheck, missionFinish, missionStart } from "@/app/arena/actions";
import { PlayClient } from "./play-client";
import { Glyph } from "./icons";
import type { RoundState } from "./engine/store";

type Run = Extract<Awaited<ReturnType<typeof missionStart>>, { ok: true }>["run"];

/**
 * A teacher's mission: the shared engine, with the round started, every answer checked and the
 * result saved on the server. The round starts here in the browser, never while the page renders.
 */
export function MissionClient(p: { assessmentId: string; game: Game; course: string }) {
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState("");
  const { assessmentId } = p;
  const gameId = p.game.id;

  useEffect(() => {
    let live = true;
    missionStart(assessmentId, gameId).then(
      (res) => {
        if (!live) return;
        if (res.ok) setRun(res.run);
        else setError(res.error);
      },
      () => live && setError("Couldn't open the mission. Check your connection."),
    );
    return () => {
      live = false;
    };
  }, [assessmentId, gameId]);

  const runId = run?.runId ?? "";
  const check = useCallback(
    async (item: Item, answer: string) => {
      const res = await missionCheck(runId, item.id, answer);
      if (!res.ok) throw new Error(res.error);
      return res.verdict;
    },
    [runId],
  );
  const onFinish = useCallback(
    async (s: RoundState) => {
      const res = await missionFinish(runId, { score: s.score, durationMs: Math.round(s.playedMs), won: s.won ?? undefined, tzOffset: -new Date().getTimezoneOffset() });
      if (!res.ok) throw new Error(res.error);
      return res.result;
    },
    [runId],
  );

  if (error) {
    return (
      <section className="arena-panel mx-auto max-w-xl p-8 text-center">
        <Glyph name="scroll" size={40} className="mx-auto text-accent" />
        <h1 className="mt-3 font-display text-3xl text-ink">{p.game.name}</h1>
        <p className="mt-2 text-muted">{error}</p>
        <Link href="/arena/missions" className="arena-btn mt-5 inline-flex rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
          Missions Board
        </Link>
      </section>
    );
  }
  if (!run) {
    return (
      <section className="arena-panel mx-auto max-w-xl p-8 text-center" aria-busy="true">
        <div className="skeleton mx-auto h-4 w-48 rounded-full" />
        <div className="skeleton mx-auto mt-3 h-9 w-56 rounded-xl" />
        <p className="mt-4 text-sm text-muted">Opening your mission…</p>
      </section>
    );
  }
  return (
    <PlayClient
      key={run.runId}
      game={p.game}
      items={run.items}
      subject={run.subject}
      level={run.level}
      topic={null}
      mode="solo"
      seed={run.runId}
      again={run.attemptsLeft > 1 ? `/arena/mission/${assessmentId}?game=${gameId}&r=${run.runId.slice(0, 8)}` : "/arena/missions"}
      next={null}
      back="/arena/missions"
      check={check}
      onFinish={onFinish}
      mission={{ title: run.title, course: p.course, attemptsLeft: run.attemptsLeft }}
    />
  );
}
