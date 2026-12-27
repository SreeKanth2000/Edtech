"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PublishPanel, type PublishBatch } from "@/components/publish-panel";
import type { GameOption } from "@/lib/arena/mission-games";
import { publishAssessment, setAssessmentStatus } from "../actions";

/**
 * Publish opens the batch picker (one or more batches, or all), with the open and close times, an
 * optional time limit and questions per student. Once published: change those, or unpublish.
 */
export function StatusToggle({
  courseId,
  assessmentId,
  status,
  batches,
  totalQuestions,
  current,
  gameOptions,
  gameBlocker,
  quizLabel,
}: {
  gameOptions: GameOption[];
  gameBlocker: string | null;
  quizLabel: string;
  courseId: string;
  assessmentId: string;
  status: "draft" | "published";
  batches: PublishBatch[];
  totalQuestions: number;
  current: { batchIds: string[]; opensAt: Date | null; closesAt: Date | null; timeLimitMinutes: number | null; questionsPerStudent: number | null; games: string[]; attemptsAllowed: number | null };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");

  const unpublish = () => {
    if (!confirm("Unpublish? Students can no longer open it. Attempts already submitted stay.")) return;
    setError("");
    startTransition(async () => {
      const res = await setAssessmentStatus(courseId, assessmentId, "draft");
      if (!res.ok) setError(res.error);
      router.refresh();
    });
  };

  return (
    <div className="w-full max-w-xl space-y-2 sm:w-auto">
      <div className="flex flex-wrap justify-end gap-2">
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition-[background-color,scale] duration-[var(--dur-ui)] hover:bg-brand/90 active:scale-[0.97]"
        >
          {status === "draft" ? "Publish" : "Change batches or times"}
        </button>
        {status === "published" && (
          <button onClick={unpublish} disabled={isPending} className="rounded-xl border border-line bg-surface px-4 py-2 text-sm font-semibold hover:bg-line/30 disabled:opacity-40">
            {isPending ? "Saving…" : "Unpublish"}
          </button>
        )}
      </div>
      {error && <p className="text-right text-xs text-danger">{error}</p>}
      {open && (
        <PublishPanel
          batches={batches}
          withTimes
          totalQuestions={totalQuestions}
          gameOptions={gameOptions}
          gameBlocker={gameBlocker}
          quizLabel={quizLabel}
          initial={status === "published" ? current : { games: current.games }}
          submitLabel={status === "draft" ? "Publish" : "Save"}
          onSubmit={(v) => publishAssessment(courseId, assessmentId, v)}
          onDone={() => {
            setOpen(false);
            router.refresh();
          }}
          onCancel={() => setOpen(false)}
        />
      )}
    </div>
  );
}
