"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function GradeForm({ submissionId, maxMarks }: { submissionId: string; maxMarks: number }) {
  const [marks, setMarks] = useState("");
  const [feedback, setFeedback] = useState("");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();

  const submit = () => {
    const m = parseFloat(marks);
    if (isNaN(m) || m < 0 || m > maxMarks) {
      setError(`Marks must be 0–${maxMarks}.`);
      return;
    }
    setError("");
    startTransition(async () => {
      const supabase = createClient();
      const { error: err } = await supabase.from("submissions").update({
        marks: m,
        feedback: feedback.trim() || null,
        graded_at: new Date().toISOString(),
      }).eq("id", submissionId);
      if (err) { setError(err.message); return; }
      router.refresh();
    });
  };

  return (
    <div className="border-t border-line pt-3 space-y-2">
      <div className="flex flex-wrap gap-2 items-end">
        <div className="space-y-1">
          <label className="text-xs font-semibold">Marks (out of {maxMarks})</label>
          <input
            type="number"
            value={marks}
            onChange={(e) => setMarks(e.target.value)}
            min={0}
            max={maxMarks}
            step={0.5}
            className="w-24 rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
          />
        </div>
        <div className="flex-1 space-y-1">
          <label className="text-xs font-semibold">Feedback (optional)</label>
          <input
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Well done on… / Consider…"
            className="w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
          />
        </div>
        <button
          onClick={submit}
          disabled={isPending || !marks}
          className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
        >
          {isPending ? "Saving…" : "Grade"}
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
