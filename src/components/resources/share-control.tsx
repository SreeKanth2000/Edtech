"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { loadShareTargets, saveResourceShares, setResourceSharingEnabled } from "@/lib/resources/actions";
import type { ShareTarget } from "@/lib/data/course-resources";

/** A batch this resource is shared with. "mine": the viewer controls it (their batch, or any for admins). */
export type Share = { batchId: string; name: string; enabled: boolean; mine: boolean };

const btn =
  "rounded-lg px-2.5 py-1 text-xs font-semibold transition-[background-color,color,scale] duration-[var(--dur-ui)] ease-out active:scale-95 disabled:opacity-50";

/**
 * Where a resource is shared with students, and the controls to change it.
 * The panel lists each course the file belongs to that the viewer teaches,
 * with their batches there by full name ("IB Economics HL – Batch 1") and an
 * "All batches of this course" option; the course being worked in comes
 * first, opened. The switch hides it from students without unsharing.
 */
export function ShareControl({ courseId, id, title, shares }: { courseId: string; id: string; title: string; shares: Share[] }) {
  const router = useRouter();
  const panelId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [targets, setTargets] = useState<ShareTarget[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const mine = shares.filter((s) => s.mine);
  const on = mine.some((s) => s.enabled);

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

  const openPanel = () => {
    if (open) return setOpen(false);
    setOpen(true);
    setTargets(null);
    start(async () => {
      setError("");
      const res = await loadShareTargets(courseId, id);
      if (!res.ok) {
        setError(res.error);
        setOpen(false);
        return;
      }
      setTargets(res.targets);
      setPicked(new Set(res.targets.flatMap((c) => c.batches.filter((b) => b.shared).map((b) => b.id))));
    });
  };

  const toggle = (ids: string[], value: boolean) =>
    setPicked((p) => {
      const next = new Set(p);
      for (const b of ids) if (value) next.add(b);
      else next.delete(b);
      return next;
    });

  return (
    <div className="min-w-40">
      {shares.length === 0 ? (
        <p className="text-xs text-muted">Not shared with students</p>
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
        <button
          type="button"
          className={`${btn} bg-brand/10 text-brand-strong hover:bg-brand/20`}
          aria-expanded={open}
          aria-controls={panelId}
          disabled={pending && !open}
          onClick={openPanel}
        >
          {shares.length ? "Change sharing" : "Share with students"}
        </button>
        {mine.length > 0 && (
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={`Visible to students: ${title}`}
            disabled={pending}
            onClick={() => run(() => setResourceSharingEnabled(courseId, id, !on))}
            className="group flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs font-semibold text-muted transition-colors hover:text-ink disabled:opacity-50"
          >
            <span aria-hidden className={`relative h-4 w-7 rounded-full transition-colors duration-[var(--dur-ui)] ease-out ${on ? "bg-success" : "bg-line"}`}>
              <span
                className={`absolute top-0.5 left-0.5 size-3 rounded-full bg-white shadow-sm transition-transform duration-[var(--dur-ui)] ease-[var(--ease-pop)] group-active:scale-90 ${on ? "translate-x-3" : ""}`}
              />
            </span>
            {on ? "On" : "Off"}
          </button>
        )}
      </div>
      {error && <p role="alert" className="pop-in mt-1 text-xs text-danger">{error}</p>}

      {open && (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label={`Share ${title} with students`}
          className="pop-in mt-2 w-80 max-w-[calc(100vw-2rem)] origin-top rounded-2xl border border-line bg-surface p-3 shadow-md"
        >
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Share “{title}” with</p>
          {!targets ? (
            <div className="space-y-2 py-1" aria-busy>
              <div className="shimmer h-4 w-40 rounded" />
              <div className="shimmer h-4 w-56 rounded" />
              <div className="shimmer h-4 w-48 rounded" />
            </div>
          ) : targets.length === 0 ? (
            <p className="py-2 text-sm text-muted">You have no batch in a course this file belongs to yet.</p>
          ) : (
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {targets.map((c, i) => {
                const ids = c.batches.map((b) => b.id);
                const all = ids.every((b) => picked.has(b));
                const some = ids.filter((b) => picked.has(b)).length;
                return (
                  <details key={c.courseId} open={i === 0} className="group rounded-xl border border-line/70 open:bg-line/10">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-sm font-semibold hover:bg-line/40">
                      <span className="min-w-0 truncate">
                        {c.course}
                        {c.courseId === courseId && <span className="ml-1.5 text-[11px] font-medium text-brand-strong">this course</span>}
                      </span>
                      <span className="shrink-0 text-[11px] font-medium text-muted tabular-nums">
                        {some} of {ids.length} shared
                      </span>
                    </summary>
                    <div className="px-1 pb-2">
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-semibold hover:bg-line/40">
                        <input type="checkbox" className="accent-[var(--color-brand-strong)]" checked={all} onChange={() => toggle(ids, !all)} />
                        All batches of this course
                      </label>
                      <ul>
                        {c.batches.map((b) => (
                          <li key={b.id}>
                            <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-line/40">
                              <input
                                type="checkbox"
                                className="accent-[var(--color-brand-strong)]"
                                checked={picked.has(b.id)}
                                onChange={() => toggle([b.id], !picked.has(b.id))}
                              />
                              {b.name}
                            </label>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </details>
                );
              })}
            </div>
          )}
          <div className="mt-2 flex justify-end gap-1">
            <button type="button" className={`${btn} text-muted hover:bg-line hover:text-ink`} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className={`${btn} bg-brand-strong text-brand-ink hover:bg-brand`}
              disabled={pending || !targets?.length}
              onClick={() =>
                run(
                  () => saveResourceShares(id, targets!.map((c) => ({ courseId: c.courseId, batchIds: c.batches.filter((b) => picked.has(b.id)).map((b) => b.id) }))),
                  () => setOpen(false),
                )
              }
            >
              {pending && targets ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
