"use client";

import { useState, useTransition } from "react";
import { setAssessmentStatus } from "../actions";

export function StatusToggle({ courseId, assessmentId, status }: { courseId: string; assessmentId: string; status: "draft" | "published" }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const next = status === "draft" ? "published" : "draft";

  const toggle = () => {
    setError("");
    startTransition(async () => {
      const res = await setAssessmentStatus(courseId, assessmentId, next);
      if (!res.ok) setError(res.error);
    });
  };

  return (
    <div className="text-right">
      <button
        onClick={toggle}
        disabled={isPending}
        className={`rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-40 ${
          status === "draft" ? "bg-brand text-white hover:bg-brand/90" : "border border-line bg-surface hover:bg-line/30"
        }`}
      >
        {isPending ? "Saving…" : status === "draft" ? "Publish to students" : "Unpublish (back to draft)"}
      </button>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
