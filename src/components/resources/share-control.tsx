"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setResourceBatches, setResourceSharingEnabled } from "@/lib/resources/actions";

export type Share = { batchId: string; name: string; enabled: boolean };
export type BatchOption = { id: string; name: string };

const btn =
  "rounded-lg px-2.5 py-1 text-xs font-semibold transition-[background-color,color,scale] duration-[var(--dur-ui)] ease-out active:scale-95 disabled:opacity-50";

/**
 * Where a resource is shared with students, and the controls to change it:
 * pick batches (or all of yours), and switch it off for students without
 * unsharing. Teachers control only their own batches; admins every batch.
 */
export function ShareControl({ courseId, id, title, shares, batches }: { courseId: string; id: string; title: string; shares: Share[]; batches: BatchOption[] }) {
  const router = useRouter();
  const panelId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const mineIds = batches.map((b) => b.id);
  const sharedMine = shares.filter((s) => mineIds.includes(s.batchId));
  const [picked, setPicked] = useState<string[]>(sharedMine.map((s) => s.batchId));
  const on = sharedMine.some((s) => s.enabled);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !panelRef.current?.parentElement?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError("");
      const res = await fn();
      if (!res.ok) setError(res.error ?? "Something went wrong.");
      else after?.();
      router.refresh();
    });

  const all = batches.length > 0 && picked.length === batches.length;
  const toggle = (b: string) => setPicked((p) => (p.includes(b) ? p.filter((x) => x !== b) : [...p, b]));

  return (
    <div className="min-w-40">
      {shares.length === 0 ? (
        <p className="text-xs text-muted">Not shared</p>
      ) : (
        <ul className="flex flex-wrap gap-1" aria-label={`Batches that see ${title}`}>
          {shares.map((s) => (
            <li
              key={s.batchId}
              className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold transition-colors duration-[var(--dur-ui)] ${s.enabled ? "bg-success/10 text-success" : "bg-line text-muted line-through decoration-1"}`}
              title={s.enabled ? "Students in this batch can see it" : "Switched off for this batch"}
            >
              <span aria-hidden className={`size-1.5 rounded-full ${s.enabled ? "bg-success" : "bg-muted/60"}`} />
              {s.name}
              <span className="sr-only">{s.enabled ? "(on)" : "(off)"}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        {batches.length > 0 && (
          <button
            type="button"
            className={`${btn} bg-brand/10 text-brand-strong hover:bg-brand/20`}
            aria-expanded={open}
            aria-controls={panelId}
            disabled={pending}
            onClick={() => {
              setPicked(sharedMine.map((s) => s.batchId));
              setOpen((o) => !o);
            }}
          >
            {shares.length ? "Change sharing" : "Share with students"}
          </button>
        )}
        {sharedMine.length > 0 && (
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={`Visible to students: ${title}`}
            disabled={pending}
            onClick={() => run(() => setResourceSharingEnabled(courseId, id, !on))}
            className="group flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs font-semibold text-muted transition-colors hover:text-ink disabled:opacity-50"
          >
            <span
              aria-hidden
              className={`relative h-4 w-7 rounded-full transition-colors duration-[var(--dur-ui)] ease-out ${on ? "bg-success" : "bg-line"}`}
            >
              <span
                className={`absolute top-0.5 left-0.5 size-3 rounded-full bg-white shadow-sm transition-transform duration-[var(--dur-ui)] ease-[var(--ease-pop)] group-active:scale-90 ${on ? "translate-x-3" : ""}`}
              />
            </span>
            {on ? "On" : "Off"}
          </button>
        )}
        {batches.length === 0 && shares.length === 0 && <p className="text-xs text-muted">You have no batch in this course.</p>}
      </div>
      {error && <p role="alert" className="pop-in mt-1 text-xs text-danger">{error}</p>}

      {open && (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label={`Share ${title} with students`}
          className="pop-in mt-2 w-60 origin-top rounded-2xl border border-line bg-surface p-3 shadow-md"
        >
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Share with</p>
          <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-semibold hover:bg-line/40">
            <input type="checkbox" className="accent-[var(--color-brand-strong)]" checked={all} onChange={() => setPicked(all ? [] : mineIds)} />
            All {batches.length === 1 ? "" : `${batches.length} `}batches
          </label>
          <div className="my-1 border-t border-line" />
          <ul className="max-h-48 overflow-y-auto">
            {batches.map((b) => (
              <li key={b.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-line/40">
                  <input type="checkbox" className="accent-[var(--color-brand-strong)]" checked={picked.includes(b.id)} onChange={() => toggle(b.id)} />
                  {b.name}
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex justify-end gap-1">
            <button type="button" className={`${btn} text-muted hover:bg-line hover:text-ink`} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className={`${btn} bg-brand-strong text-brand-ink hover:bg-brand`}
              disabled={pending}
              onClick={() => run(() => setResourceBatches(courseId, id, picked), () => setOpen(false))}
            >
              {pending ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
