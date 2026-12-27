"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { releaseResults } from "../actions";

/**
 * "Release results": students see their scores and feedback now instead of when the quiz closes.
 * Marks the teacher hasn't confirmed yet are released as the AI marked them.
 */
export function PublishResults({
  courseId,
  assessmentId,
  submitted,
  unconfirmed,
  released,
}: {
  courseId: string;
  assessmentId: string;
  submitted: number;
  unconfirmed: number;
  released: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  if (submitted === 0 && !message) return null;

  const release = () => {
    const warn = unconfirmed > 0 ? ` ${unconfirmed} result${unconfirmed === 1 ? " hasn't" : "s haven't"} been confirmed yet and will be released as the AI marked ${unconfirmed === 1 ? "it" : "them"}.` : "";
    if (!confirm(`Release results now? Students see their scores and feedback (never the answer key).${warn}`)) return;
    setMessage("");
    startTransition(async () => {
      const res = await releaseResults(courseId, assessmentId);
      setMessage(res.ok ? `Released ${res.count} result${res.count === 1 ? "" : "s"}.` : res.error);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      {message && <p className="text-sm text-muted">{message}</p>}
      {released ? (
        <span className="text-sm text-muted">Results released</span>
      ) : (
        <button
          onClick={release}
          disabled={isPending}
          className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition-[background-color,scale] duration-[var(--dur-ui)] hover:bg-brand/90 active:scale-[0.97] disabled:opacity-40"
        >
          {isPending ? "Releasing…" : "Release results"}
        </button>
      )}
    </div>
  );
}
