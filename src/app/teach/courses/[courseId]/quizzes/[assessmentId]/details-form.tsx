"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ASSESSMENT_KINDS, ASSESSMENT_KIND_LABEL, type AssessmentKind } from "@/lib/assessment-kinds";
import { deleteAssessment, updateAssessment } from "../actions";

const input = "rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand";

/** Edit the title, quiz/test and audience of an assessment, or delete it. */
export function DetailsForm({
  courseId,
  assessmentId,
  initial,
  batches,
  attempts,
}: {
  courseId: string;
  assessmentId: string;
  initial: { title: string; kind: AssessmentKind; batchId: string | null };
  batches: { id: string; name: string }[];
  attempts: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(initial.title);
  const [kind, setKind] = useState(initial.kind);
  const [batchId, setBatchId] = useState(initial.batchId ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "save" | "delete">("");
  const [isPending, startTransition] = useTransition();

  const save = () => {
    setError("");
    setBusy("save");
    startTransition(async () => {
      const res = await updateAssessment(courseId, assessmentId, { title, kind, batchId: batchId || null });
      setBusy("");
      if (!res.ok) return setError(res.error);
      setOpen(false);
      router.refresh();
    });
  };

  const remove = () => {
    const warning = attempts > 0 ? ` ${attempts} student attempt${attempts === 1 ? "" : "s"} will be deleted too.` : "";
    if (!confirm(`Delete this assessment and all its questions?${warning}`)) return;
    setError("");
    setBusy("delete");
    startTransition(async () => {
      const res = await deleteAssessment(courseId, assessmentId);
      if (!res.ok) {
        setBusy("");
        return setError(res.error);
      }
      router.push(`/teach/courses/${courseId}/quizzes`);
    });
  };

  if (!open) {
    return (
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <button onClick={() => setOpen(true)} className="text-sm font-semibold text-brand-strong hover:underline">
          Edit details
        </button>
        <button onClick={remove} disabled={isPending} className="text-sm font-semibold text-red-600 hover:underline disabled:opacity-40">
          {busy === "delete" ? "Deleting…" : "Delete assessment"}
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mb-6 rounded-2xl border border-line bg-surface p-5 space-y-3">
      <h2 className="font-semibold">Details</h2>
      <div className="space-y-1">
        <label className="text-sm font-medium">Title</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} className={`w-full ${input}`} />
      </div>
      <div className="flex gap-4">
        {ASSESSMENT_KINDS.map((k) => (
          <label key={k} className="flex items-center gap-2 text-sm">
            <input type="radio" name="details-kind" checked={kind === k} onChange={() => setKind(k)} />
            {ASSESSMENT_KIND_LABEL[k]}
          </label>
        ))}
      </div>
      <div className="space-y-1">
        <label className="text-sm font-medium">Class / batch</label>
        <select value={batchId} onChange={(e) => setBatchId(e.target.value)} className={`w-full ${input}`}>
          <option value="">All batches of this course</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-3">
        <button
          onClick={save}
          disabled={isPending || !title.trim()}
          className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
        >
          {busy === "save" ? "Saving…" : "Save"}
        </button>
        <button onClick={() => setOpen(false)} className="text-sm text-muted hover:text-ink">Cancel</button>
      </div>
    </div>
  );
}
