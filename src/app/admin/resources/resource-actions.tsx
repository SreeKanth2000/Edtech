"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteResource, reprocessResource } from "./actions";
import { runProcessing } from "./process-loop";

const link = "text-xs font-semibold text-brand-strong hover:underline disabled:opacity-40";

/** Continue / Re-process / Delete for one resource row. */
export function ResourceActions({ id, status, title }: { id: string; status: string; title: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"" | "process" | "delete">("");
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  const process = async (restart: boolean) => {
    setError("");
    setBusy("process");
    try {
      if (restart) {
        const reset = await reprocessResource(id);
        if (!reset.ok) return setError(reset.error);
        router.refresh();
      }
      const res = await runProcessing(id, (done, total) => {
        setProgress(total ? `Page ${done} of ${total}` : "");
        router.refresh();
      });
      if (!res.ok) setError(res.error);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy("");
      setProgress("");
    }
  };

  const remove = async () => {
    if (!confirm(`Delete "${title}"? The file and its extracted text will be removed.`)) return;
    setError("");
    setBusy("delete");
    try {
      const res = await deleteResource(id);
      if (!res.ok) setError(res.error);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy("");
    }
  };

  const canContinue = status === "pending" || status === "processing";
  const canReprocess = status === "ready" || status === "no_text" || status === "failed";

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap justify-end gap-3">
        {canContinue && (
          <button onClick={() => process(false)} disabled={!!busy} className={link}>
            {busy === "process" ? "Processing…" : "Continue"}
          </button>
        )}
        {canReprocess && (
          <button
            onClick={() => confirm("Extract the text again from page 1?") && process(true)}
            disabled={!!busy}
            className={link}
          >
            {busy === "process" ? "Processing…" : "Re-process"}
          </button>
        )}
        <button onClick={remove} disabled={!!busy} className="text-xs font-semibold text-red-600 hover:underline disabled:opacity-40">
          {busy === "delete" ? "Deleting…" : "Delete"}
        </button>
      </div>
      {progress && <p className="text-xs text-muted">{progress}</p>}
      {error && <p className="max-w-xs text-right text-xs text-red-600">{error}</p>}
    </div>
  );
}
