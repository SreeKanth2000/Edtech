"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createRoomAction } from "@/app/arena/actions";
import { GAME_TINT, GamePreview } from "./cabinets";

type LiveGame = { id: string; name: string; blurb: string; group: string; hue: string; subjects: readonly string[]; seconds: number };
type Option = { id: string; label: string };

export function CreateRoomForm({
  games,
  topics,
  subjects,
  levels,
  initial,
}: {
  games: LiveGame[];
  topics: Record<string, Record<string, { id: string; title: string }[]>>;
  subjects: Option[];
  levels: Option[];
  initial: { gameId: string; subject: string; level: string; topic: string | null };
}) {
  const router = useRouter();
  const [gameId, setGameId] = useState(initial.gameId);
  const [subject, setSubject] = useState(initial.subject);
  const [level, setLevel] = useState(initial.level);
  const [topic, setTopic] = useState(initial.topic ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const game = games.find((g) => g.id === gameId) ?? games[0];
  const subjectOk = game?.subjects.includes(subject);
  const topicList = topics[subject]?.[level] ?? [];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await createRoomAction({ gameId, subject, level, topic: topic || null });
      if (res.ok) router.push(`/arena/room/${res.code}`);
      else setError(res.error);
    });
  };

  if (!game) return <p className="arena-panel p-6 text-center text-muted">No live games are available yet.</p>;

  return (
    <form onSubmit={submit} className="arena-panel space-y-5 p-5 sm:p-6">
      <fieldset>
        <legend className="font-display text-2xl text-ink">1. Choose a game</legend>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {games.map((g) => (
            <label key={g.id} className={`chat-press flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-2.5 ${g.id === gameId ? "border-brand bg-brand/5" : "border-line bg-surface hover:border-brand/50"}`}>
              <input type="radio" name="game" value={g.id} checked={g.id === gameId} onChange={() => setGameId(g.id)} className="sr-only" />
              <span className="relative h-12 w-16 shrink-0 overflow-hidden rounded-xl">
                <GamePreview group={g.group} tint={GAME_TINT[g.hue] ?? GAME_TINT.brand} />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold text-ink">{g.name}</span>
                <span className="block text-xs text-muted">{g.seconds} s shared clock</span>
              </span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm text-muted">{game.blurb}</p>
      </fieldset>

      <fieldset className="grid gap-3 sm:grid-cols-3">
        <legend className="mb-2 font-display text-2xl text-ink">2. Choose what to play on</legend>
        <label className="text-sm font-semibold text-ink">
          Subject
          <select name="subject" value={subject} onChange={(e) => (setSubject(e.target.value), setTopic(""))} className="mt-1 w-full rounded-xl border-2 border-line bg-surface px-3 py-2 text-ink">
            {subjects.map((s) => (
              <option key={s.id} value={s.id} disabled={!game.subjects.includes(s.id)}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold text-ink">
          Level
          <select name="level" value={level} onChange={(e) => (setLevel(e.target.value), setTopic(""))} className="mt-1 w-full rounded-xl border-2 border-line bg-surface px-3 py-2 text-ink">
            {levels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold text-ink">
          Topic
          <select name="topic" value={topic} onChange={(e) => setTopic(e.target.value)} className="mt-1 w-full rounded-xl border-2 border-line bg-surface px-3 py-2 text-ink">
            <option value="">Mixed topics</option>
            {topicList.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </label>
      </fieldset>

      {!subjectOk && <p className="text-sm text-coral">{game.name} doesn&apos;t cover this subject. Pick another subject.</p>}
      {error && (
        <p className="rounded-xl bg-coral/10 p-3 text-sm text-ink" role="alert">
          {error}
        </p>
      )}
      <div className="flex justify-center">
        <button type="submit" disabled={pending || !subjectOk} className="arena-btn rounded-full bg-brand px-8 py-3.5 font-display text-xl text-white disabled:opacity-60">
          {pending ? "Making your invite…" : "Make an invite link"}
        </button>
      </div>
    </form>
  );
}
