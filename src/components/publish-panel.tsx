"use client";

import { useId, useState, useTransition } from "react";
import type { GameOption } from "@/lib/arena/mission-games";
import { GAME_TINT, GamePreview } from "@/components/arena/cabinets";
import { DEFAULT_TIME_ZONE, fromZonedInput, toZonedInput } from "@/lib/dates";
import { useTimeZone } from "./time-zone";

export type PublishBatch = { id: string; name: string };
export type PublishValues = {
  batchIds: string[];
  opensAt: string;
  closesAt: string;
  timeLimitMinutes: number | null;
  questionsPerStudent: number | null;
  /** Posted as a Brain Arena game (a mission): the games chosen. */
  games?: string[];
  attemptsAllowed?: number | null;
};
type Result = { ok: true } | { ok: false; error: string };

const field = "w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand";


/**
 * The batch picker used everywhere something is published to students: one or more batches of the
 * course, or all of them, never "everyone" without a choice. For a quiz, test or assessment it also
 * asks when it opens and closes, an optional time limit and an optional number of questions per
 * student (drawn at random from the whole set).
 */
export function PublishPanel({
  batches,
  withTimes,
  totalQuestions = 0,
  initial,
  submitLabel,
  onSubmit,
  onDone,
  onCancel,
  gameOptions,
  gameBlocker,
  quizLabel = "Quiz",
}: {
  /** Offer "Post as game": the games that fit (worked out from the questions, no AI). */
  gameOptions?: GameOption[];
  /** Why it can't be a game (e.g. written questions), shown instead of the games. */
  gameBlocker?: string | null;
  quizLabel?: string;
  batches: PublishBatch[];
  withTimes: boolean;
  totalQuestions?: number;
  initial?: Partial<{ batchIds: string[]; opensAt: Date | null; closesAt: Date | null; timeLimitMinutes: number | null; questionsPerStudent: number | null; games: string[]; attemptsAllowed: number | null }>;
  submitLabel: string;
  onSubmit: (v: PublishValues) => Promise<Result>;
  onDone?: (v: PublishValues) => void;
  onCancel?: () => void;
}) {
  const uid = useId();
  const [chosen, setChosen] = useState<string[]>(initial?.batchIds?.filter((id) => batches.some((b) => b.id === id)) ?? (batches.length === 1 ? [batches[0].id] : []));
  // The times are typed in the teacher's own time zone and sent as UTC.
  const tz = useTimeZone();
  const [opens, setOpens] = useState(() => toZonedInput(initial?.opensAt ?? new Date(), tz));
  const [closes, setCloses] = useState(() => toZonedInput(initial?.closesAt ?? new Date(Date.now() + 7 * 24 * 3600_000), tz));
  const [limit, setLimit] = useState(initial?.timeLimitMinutes ? String(initial.timeLimitMinutes) : "");
  const [per, setPer] = useState(initial?.questionsPerStudent ? String(initial.questionsPerStudent) : "");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const offerGames = gameOptions !== undefined;
  const [asGame, setAsGame] = useState(Boolean(initial?.games?.length));
  const [games, setGames] = useState<string[]>(initial?.games?.filter((g) => gameOptions?.some((o) => o.id === g)) ?? []);
  const [attempts, setAttempts] = useState(String(initial?.attemptsAllowed ?? 1));
  const toggleGame = (id: string) => setGames((g) => (g.includes(id) ? g.filter((x) => x !== id) : [...g, id]));
  const all = batches.length > 0 && chosen.length === batches.length;

  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  const submit = () => {
    setError("");
    if (!chosen.length) return setError("Choose at least one batch.");
    const v: PublishValues = {
      batchIds: chosen,
      opensAt: fromZonedInput(opens, tz)?.toISOString() ?? "",
      closesAt: fromZonedInput(closes, tz)?.toISOString() ?? "",
      timeLimitMinutes: limit.trim() ? Number(limit) : null,
      questionsPerStudent: per.trim() ? Number(per) : null,
      games: offerGames && asGame ? games : [],
      attemptsAllowed: offerGames && asGame ? Number(attempts) : null,
    };
    if (offerGames && asGame && !games.length) return setError("Choose at least one game, or post it as a quiz.");
    if ((withTimes || (offerGames && asGame)) && !(new Date(closes) > new Date(opens))) return setError("The close time must be after the open time.");
    start(async () => {
      const res = await onSubmit(v);
      if (!res.ok) return setError(res.error);
      onDone?.(v);
    });
  };

  if (batches.length === 0) {
    return <p className="text-sm text-muted">You have no batches in this course yet, so there&apos;s no one to publish to. Batches appear once students enrol.</p>;
  }

  return (
    <div className="chat-unfold space-y-4 rounded-2xl border border-line bg-surface p-4 text-sm">
      {offerGames && (
        <fieldset className="space-y-3">
          <legend className="mb-1 font-semibold">Post as</legend>
          <div role="radiogroup" className="inline-flex rounded-xl bg-bg p-1">
            {[
              { v: false, label: quizLabel },
              { v: true, label: "Game" },
            ].map((o) => (
              <button
                key={o.label}
                type="button"
                role="radio"
                aria-checked={asGame === o.v}
                onClick={() => setAsGame(o.v)}
                className="rounded-lg px-4 py-1.5 font-semibold text-muted transition-[background-color,color,scale] duration-[var(--dur-ui)] active:scale-[0.97] aria-checked:bg-surface aria-checked:text-ink aria-checked:shadow-sm"
              >
                {o.label}
              </button>
            ))}
          </div>
          {asGame &&
            (gameBlocker ? (
              <p className="rounded-xl bg-accent/15 px-3 py-2 text-ink">{gameBlocker}</p>
            ) : (
              <div className="chat-unfold space-y-2">
                <p className="text-muted">Students play it in Brain Arena (Missions Board) and it&apos;s listed in their Assignments. Their mark comes to your Grading queue. Pick one or more games:</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {gameOptions!.map((g) => {
                    const on = games.includes(g.id);
                    return (
                      <label key={g.id} className="group relative flex cursor-pointer gap-3 rounded-xl border-2 border-line p-2 transition-[border-color,background-color] duration-[var(--dur-ui)] has-[:checked]:border-brand has-[:checked]:bg-brand/5">
                        <input type="checkbox" checked={on} onChange={() => toggleGame(g.id)} className="sr-only" />
                        <span className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg">
                          <GamePreview group={g.group} tint={GAME_TINT[g.hue] ?? GAME_TINT.brand} />
                        </span>
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 font-semibold text-ink">
                            {g.name}
                            {on && <span aria-hidden className="text-brand-strong">✓</span>}
                          </span>
                          <span className="block text-xs text-muted">{g.blurb}</span>
                          <span className="block text-xs text-brand-strong">{g.why}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
                <label className="flex items-center gap-2" htmlFor={`${uid}-attempts`}>
                  <span className="font-semibold">Attempts</span>
                  <select id={`${uid}-attempts`} value={attempts} onChange={(e) => setAttempts(e.target.value)} className="rounded-xl border border-line bg-bg px-2 py-1.5">
                    <option value="1">1 (recommended)</option>
                    <option value="2">2, best counts</option>
                    <option value="3">3, best counts</option>
                  </select>
                </label>
              </div>
            ))}
        </fieldset>
      )}

      <fieldset className="space-y-2">
        <legend className="mb-1 font-semibold">Batches</legend>
        <label className="flex min-h-10 items-center gap-2 rounded-xl px-2 hover:bg-line/30">
          <input type="checkbox" checked={all} onChange={() => setChosen(all ? [] : batches.map((b) => b.id))} className="size-4 accent-[var(--color-brand)]" />
          <span className="font-medium">All batches of this course ({batches.length})</span>
        </label>
        <div className="grid gap-1 sm:grid-cols-2">
          {batches.map((b) => (
            <label key={b.id} className="flex min-h-10 items-center gap-2 rounded-xl px-2 hover:bg-line/30">
              <input type="checkbox" checked={chosen.includes(b.id)} onChange={() => toggle(b.id)} className="size-4 accent-[var(--color-brand)]" />
              <span>{b.name}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {(withTimes || (offerGames && asGame)) && (
        <div className="grid gap-3 sm:grid-cols-2">
          <p className="text-xs text-muted sm:col-span-2">Times are in {tz === DEFAULT_TIME_ZONE ? "India time (IST)" : tz.replace(/_/g, " ")}.</p>
          <label className="space-y-1" htmlFor={`${uid}-opens`}>
            <span className="font-semibold">Opens</span>
            <input id={`${uid}-opens`} type="datetime-local" value={opens} onChange={(e) => setOpens(e.target.value)} className={field} />
          </label>
          <label className="space-y-1" htmlFor={`${uid}-closes`}>
            <span className="font-semibold">Closes</span>
            <input id={`${uid}-closes`} type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} className={field} />
            <span className="block text-xs text-muted">Students see their mark as soon as it&apos;s marked; corrected sheets after this, or when you release them.</span>
          </label>
          <label className="space-y-1" htmlFor={`${uid}-limit`}>
            <span className="font-semibold">Time limit (minutes, optional)</span>
            <input id={`${uid}-limit`} type="number" min={1} max={600} inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="No limit" className={field} />
          </label>
          {totalQuestions > 1 && (
            <label className="space-y-1" htmlFor={`${uid}-per`}>
              <span className="font-semibold">Questions per student (optional)</span>
              <input
                id={`${uid}-per`}
                type="number"
                min={1}
                max={totalQuestions}
                inputMode="numeric"
                value={per}
                onChange={(e) => setPer(e.target.value)}
                placeholder={`All ${totalQuestions}`}
                className={field}
              />
              <span className="block text-xs text-muted">Fewer than {totalQuestions}: each student gets a different random set.</span>
            </label>
          )}
          <p className="text-xs text-muted sm:col-span-2">
            {offerGames && asGame ? "Each student's first answer to each question counts." : "One attempt per student."} Question order and answer options are shuffled for each student.
          </p>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={submit}
          disabled={pending}
          className="chat-press rounded-xl bg-brand px-4 py-2 font-semibold text-white transition-[background-color,scale] duration-[var(--dur-ui)] hover:bg-brand/90 disabled:opacity-40"
        >
          {pending ? "Publishing…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={pending} className="rounded-xl px-4 py-2 font-semibold text-muted hover:bg-line/40 hover:text-ink">
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
