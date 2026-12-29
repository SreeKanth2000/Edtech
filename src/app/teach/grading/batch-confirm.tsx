"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { confirmBatchMarks } from "@/app/teach/courses/[courseId]/tests/actions";

/**
 * Confirm the marks of a whole batch for one test at once, and choose when its students get their
 * corrected sheets: now, or after the closing time. Students already see their overall mark.
 */
export function BatchConfirm({
  courseId,
  assessmentId,
  batchId,
  title,
  batchName,
  ready,
  waiting,
  closes,
}: {
  courseId: string;
  assessmentId: string;
  batchId: string;
  /** "Elasticity test (Test)". */
  title: string;
  batchName: string;
  /** Marked attempts waiting for confirmation. */
  ready: number;
  /** Attempts still being marked. */
  waiting: number;
  /** "29 Dec 2026, 3:08 pm IST", or null with no closing time. */
  closes: string | null;
}) {
  const router = useRouter();
  const [release, setRelease] = useState<"now" | "close">("close");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const go = () =>
    start(async () => {
      setMsg(null);
      const res = await confirmBatchMarks(courseId, assessmentId, batchId, release);
      if (!res.ok) return setMsg({ ok: false, text: res.error });
      const n = `${res.confirmed} attempt${res.confirmed === 1 ? "" : "s"} confirmed`;
      const when = release === "now" ? "Their corrected sheets are visible now." : closes ? `Corrected sheets go out at ${closes}.` : "Corrected sheets go out when you release them.";
      setMsg({ ok: true, text: `${n}. ${when}${res.waiting ? ` ${res.waiting} still being marked stay in the queue.` : ""}` });
      router.refresh();
    });

  const name = `batch-release-${assessmentId}-${batchId}`;
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 text-sm">
      <p className="font-semibold">
        {title} · {batchName}
      </p>
      <p className="text-xs text-muted">
        {ready} marked attempt{ready === 1 ? "" : "s"} to confirm{waiting ? ` · ${waiting} still being marked` : ""}. Students already see their overall mark.
      </p>
      <fieldset className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        <legend className="sr-only">When this batch sees the corrected sheets</legend>
        {([
          ["now", "Show corrected sheets now"],
          ["close", closes ? `After the closing time (${closes})` : "When I release them"],
        ] as const).map(([value, label]) => (
          <label key={value} className="flex cursor-pointer items-center gap-2">
            <input type="radio" name={name} value={value} checked={release === value} onChange={() => setRelease(value)} className="accent-[var(--brand)]" />
            {label}
          </label>
        ))}
      </fieldset>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={go}
          disabled={pending || ready === 0}
          className="rounded-xl bg-brand px-4 py-2 font-semibold text-white transition-[background-color,scale] duration-[var(--dur-ui)] hover:bg-brand/90 active:scale-[0.97] disabled:opacity-40"
        >
          {pending ? "Confirming…" : `Confirm all ${ready} for ${batchName}`}
        </button>
        {msg && (
          <p role="status" className={msg.ok ? "text-brand-strong" : "text-red-600"}>
            {msg.text}
          </p>
        )}
      </div>
    </div>
  );
}
