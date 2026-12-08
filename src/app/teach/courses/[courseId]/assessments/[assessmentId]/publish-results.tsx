"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { publishResults } from "../actions";

/** Publishes every marked result of this assessment that students can't see yet. */
export function PublishResults({ courseId, assessmentId, ready }: { courseId: string; assessmentId: string; ready: number }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  if (ready === 0 && !message) return null;

  const publish = () => {
    if (!confirm(`Publish ${ready} marked result${ready === 1 ? "" : "s"}? Those students will see their marks, your comments and the answer key.`)) return;
    setMessage("");
    startTransition(async () => {
      const res = await publishResults(courseId, assessmentId);
      setMessage(res.ok ? `Published ${res.count} result${res.count === 1 ? "" : "s"}.` : res.error);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      {message && <p className="text-sm text-muted">{message}</p>}
      {ready > 0 && (
        <button
          onClick={publish}
          disabled={isPending}
          className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
        >
          {isPending ? "Publishing…" : `Publish ${ready} marked result${ready === 1 ? "" : "s"}`}
        </button>
      )}
    </div>
  );
}
