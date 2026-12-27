"use client";

import { useId, useState, useTransition } from "react";

export type PublishBatch = { id: string; name: string };
export type PublishValues = {
  batchIds: string[];
  opensAt: string;
  closesAt: string;
  timeLimitMinutes: number | null;
  questionsPerStudent: number | null;
};
type Result = { ok: true } | { ok: false; error: string };

const field = "w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand";

/** A Date as the value of a datetime-local input, in the teacher's own time zone. */
function localInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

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
}: {
  batches: PublishBatch[];
  withTimes: boolean;
  totalQuestions?: number;
  initial?: Partial<{ batchIds: string[]; opensAt: Date | null; closesAt: Date | null; timeLimitMinutes: number | null; questionsPerStudent: number | null }>;
  submitLabel: string;
  onSubmit: (v: PublishValues) => Promise<Result>;
  onDone?: (v: PublishValues) => void;
  onCancel?: () => void;
}) {
  const uid = useId();
  const [chosen, setChosen] = useState<string[]>(initial?.batchIds?.filter((id) => batches.some((b) => b.id === id)) ?? (batches.length === 1 ? [batches[0].id] : []));
  const [opens, setOpens] = useState(() => localInput(initial?.opensAt ?? new Date()));
  const [closes, setCloses] = useState(() => localInput(initial?.closesAt ?? new Date(Date.now() + 7 * 24 * 3600_000)));
  const [limit, setLimit] = useState(initial?.timeLimitMinutes ? String(initial.timeLimitMinutes) : "");
  const [per, setPer] = useState(initial?.questionsPerStudent ? String(initial.questionsPerStudent) : "");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const all = batches.length > 0 && chosen.length === batches.length;

  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  const submit = () => {
    setError("");
    if (!chosen.length) return setError("Choose at least one batch.");
    const v: PublishValues = {
      batchIds: chosen,
      opensAt: new Date(opens).toISOString(),
      closesAt: new Date(closes).toISOString(),
      timeLimitMinutes: limit.trim() ? Number(limit) : null,
      questionsPerStudent: per.trim() ? Number(per) : null,
    };
    if (withTimes && !(new Date(closes) > new Date(opens))) return setError("The close time must be after the open time.");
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

      {withTimes && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1" htmlFor={`${uid}-opens`}>
            <span className="font-semibold">Opens</span>
            <input id={`${uid}-opens`} type="datetime-local" value={opens} onChange={(e) => setOpens(e.target.value)} className={field} />
          </label>
          <label className="space-y-1" htmlFor={`${uid}-closes`}>
            <span className="font-semibold">Closes</span>
            <input id={`${uid}-closes`} type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} className={field} />
            <span className="block text-xs text-muted">Results reach students after this, once you&apos;ve confirmed the marks.</span>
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
          <p className="text-xs text-muted sm:col-span-2">One attempt per student. Question order and answer options are shuffled for each student.</p>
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
