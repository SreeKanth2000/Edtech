"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { reviewAttempt } from "../../../actions";

export type ReviewStatus = "none" | "pending" | "running" | "done" | "failed" | "skipped";

/**
 * The AI's suggested marking, seen only by teachers. Starts the review by
 * itself when it hasn't run yet, so opening the attempt is enough.
 */
export function AiReviewPanel({
  courseId,
  assessmentId,
  attemptId,
  status,
  summary,
  error,
  stale,
}: {
  courseId: string;
  assessmentId: string;
  attemptId: string;
  status: ReviewStatus;
  summary: string;
  error: string;
  /** A "running" review that has been stuck for minutes. */
  stale: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const started = useRef(false);

  const run = (again: boolean) => {
    setMessage("");
    startTransition(async () => {
      const res = await reviewAttempt(courseId, assessmentId, attemptId, again);
      if (!res.ok) setMessage(res.error);
      router.refresh();
    });
  };

  useEffect(() => {
    if (started.current) return;
    if (status === "none" || status === "pending" || (status === "running" && stale)) {
      started.current = true;
      run(false);
    }
    // Runs once per page load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const busy = isPending || (status === "running" && !stale);

  return (
    <div className="mb-6 rounded-2xl border border-line bg-surface p-6 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">AI review <span className="text-xs font-normal text-muted">· only teachers see this</span></h2>
        {!busy && (status === "done" || status === "failed" || status === "skipped") && (
          <button onClick={() => run(true)} className="text-sm font-semibold text-brand-strong hover:underline">
            {status === "done" ? "Review again" : "Try AI review again"}
          </button>
        )}
        {status === "running" && !isPending && (
          <button onClick={() => router.refresh()} className="text-sm font-semibold text-brand-strong hover:underline">
            Refresh
          </button>
        )}
      </div>
      {busy ? (
        <p className="text-sm text-muted">The AI is reading the answers and suggesting marks. This can take a minute…</p>
      ) : status === "done" ? (
        <>
          <p className="text-sm text-muted">Suggested marks and comments are filled in below. Check them, change anything, then save or publish.</p>
          {summary && <p className="text-sm whitespace-pre-wrap">{summary}</p>}
          {error && <p className="text-sm text-red-600">{error}</p>}
        </>
      ) : status === "failed" || status === "skipped" ? (
        <p className="text-sm text-red-600">{error || "The AI review didn't finish. Mark this attempt by hand."}</p>
      ) : (
        <p className="text-sm text-muted">Not reviewed yet.</p>
      )}
      {message && <p className="text-sm text-red-600">{message}</p>}
    </div>
  );
}
