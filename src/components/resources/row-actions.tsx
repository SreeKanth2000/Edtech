"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteCourseResource, reprocessCourseResource } from "@/lib/resources/actions";
import { ACCEPT, processUntilDone, uploadCourseFile } from "./upload";

const btn =
  "rounded-lg px-2.5 py-1 text-xs font-semibold transition-[background-color,color,scale] duration-[var(--dur-ui)] ease-out active:scale-95 disabled:opacity-50";

/** Replace (upload a new version, then remove the old one), re-read, continue, delete. */
export function ResourceRowActions({
  courseId,
  id,
  title,
  chapterId,
  status,
}: {
  courseId: string;
  id: string;
  title: string;
  chapterId: string | null;
  status: string;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError("");
      const res = await fn();
      if (!res.ok) setError(res.error ?? "Something went wrong.");
      setNote("");
      router.refresh();
    });

  const replace = (file: File | null) => {
    if (!file) return;
    run(async () => {
      const up = await uploadCourseFile({ courseId, chapterId, title, file }, (p) => setNote(p.label));
      if (!up.ok) return up;
      return deleteCourseResource(courseId, id);
    });
  };

  const resume = () =>
    run(async () => {
      if (status === "failed" || status === "no_text") {
        const r = await reprocessCourseResource(courseId, id);
        if (!r.ok) return r;
      }
      return processUntilDone(courseId, id, (p) => setNote(p.label));
    });

  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {note && <span className="text-xs text-muted" role="status">{note}</span>}
      {error && <span role="alert" className="pop-in text-xs text-danger">{error}</span>}
      {(status === "pending" || status === "processing") && (
        <button type="button" className={`${btn} bg-brand/10 text-brand-strong hover:bg-brand/20`} disabled={pending} onClick={resume}>
          Continue
        </button>
      )}
      {(status === "failed" || status === "no_text" || status === "ready") && (
        <button type="button" className={`${btn} text-muted hover:bg-line hover:text-ink`} disabled={pending} onClick={resume}>
          Re-read
        </button>
      )}
      <input ref={fileRef} type="file" accept={ACCEPT} className="sr-only" aria-label={`Replace ${title}`} onChange={(e) => replace(e.target.files?.[0] ?? null)} />
      <button type="button" className={`${btn} text-muted hover:bg-line hover:text-ink`} disabled={pending} onClick={() => fileRef.current?.click()}>
        Replace
      </button>
      <button
        type="button"
        className={`${btn} text-danger hover:bg-danger/10`}
        disabled={pending}
        onClick={() => {
          if (confirm(`Delete “${title}”? It is removed from the assistant's search too.`)) run(() => deleteCourseResource(courseId, id));
        }}
      >
        Delete
      </button>
    </div>
  );
}
