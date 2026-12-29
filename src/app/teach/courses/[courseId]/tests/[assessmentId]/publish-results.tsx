"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { releaseCorrectedSheet } from "../actions";

export type SheetBatch = { id: string; name: string; released: boolean; mine: boolean };

/**
 * "Release corrected sheet", one batch at a time: that batch's students see each answer marked right
 * or wrong, the correct answers, marks per question and the feedback now, instead of when it closes.
 * Their overall mark is shown to them as soon as it is marked either way.
 */
export function PublishResults({
  courseId,
  assessmentId,
  submitted,
  unconfirmed,
  closed,
  batches,
  releasedForAll,
}: {
  courseId: string;
  assessmentId: string;
  submitted: number;
  unconfirmed: number;
  closed: boolean;
  /** The batches it was posted to; empty for a quiz posted before batch lists existed. */
  batches: SheetBatch[];
  releasedForAll: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  if (submitted === 0 && !message) return null;
  if (closed || releasedForAll) return <span className="text-sm text-muted">Corrected sheets released{closed ? " (closed)" : ""}</span>;

  const release = (ids: string[], label: string) => {
    const warn =
      unconfirmed > 0
        ? ` ${unconfirmed} mark${unconfirmed === 1 ? " hasn't" : "s haven't"} been confirmed yet and will be released as the AI marked ${unconfirmed === 1 ? "it" : "them"}; you can still change ${unconfirmed === 1 ? "it" : "them"}.`
        : "";
    if (!confirm(`Release the corrected sheet for ${label}? Students see which answers were right or wrong, the correct answers, marks and feedback.${warn}`)) return;
    setMessage("");
    setBusy(ids.join(",") || "all");
    startTransition(async () => {
      const res = await releaseCorrectedSheet(courseId, assessmentId, ids);
      setMessage(res.ok ? `Released ${res.count} corrected sheet${res.count === 1 ? "" : "s"}.` : res.error);
      setBusy(null);
      router.refresh();
    });
  };

  const button = (ids: string[], label: string, text: string) => (
    <button
      onClick={() => release(ids, label)}
      disabled={isPending}
      className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition-[background-color,scale] duration-[var(--dur-ui)] hover:bg-brand/90 active:scale-[0.97] disabled:opacity-40"
    >
      {isPending && busy === (ids.join(",") || "all") ? "Releasing…" : text}
    </button>
  );

  // A quiz posted before batch lists existed: one release for everyone.
  if (batches.length === 0) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        {message && <p className="text-sm text-muted">{message}</p>}
        {button([], "every student", "Release corrected sheet")}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-2">
      {message && <p className="text-sm text-muted">{message}</p>}
      <ul className="flex flex-col items-end gap-2">
        {batches.map((b) => (
          <li key={b.id} className="flex flex-wrap items-center justify-end gap-3">
            <span className="text-sm">{b.name}</span>
            {b.released ? (
              <span className="text-sm text-muted">Corrected sheet released</span>
            ) : b.mine ? (
              button([b.id], b.name, "Release corrected sheet")
            ) : (
              <span className="text-sm text-muted">Another teacher&apos;s batch</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
