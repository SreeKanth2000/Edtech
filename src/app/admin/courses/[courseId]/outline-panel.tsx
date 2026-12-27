"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import type { OutlinePreview } from "@/lib/outline/import";
import { applyOutline, readOutline } from "./outline-actions";

type Ready = Extract<OutlinePreview, { ok: true }>;

/**
 * Fills the course's chapters and lessons from its latest textbook edition, once, when the admin
 * asks: read the contents, check the preview, then save. Existing chapters and lessons are kept.
 */
export function OutlinePanel({ courseId, last }: { courseId: string; last: string | null }) {
  const [preview, setPreview] = useState<Ready | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const read = (useAi: boolean) =>
    start(async () => {
      setNote(null);
      const res = await readOutline(courseId, useAi);
      if (res.ok) setPreview(res);
      else {
        setPreview(null);
        setNote({ ok: false, text: res.error });
      }
    });
  const save = () =>
    start(async () => {
      if (!preview) return;
      const res = await applyOutline(courseId, preview);
      if (res.ok) {
        setPreview(null);
        setNote({ ok: true, text: `Added ${res.chaptersAdded} chapter${res.chaptersAdded === 1 ? "" : "s"} and ${res.lessonsAdded} lesson${res.lessonsAdded === 1 ? "" : "s"}. Nothing already there was changed.` });
      } else setNote({ ok: false, text: res.error });
    });

  const lessons = preview?.outline.chapters.reduce((n, c) => n + c.lessons.length, 0) ?? 0;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        Reads the contents page of this course&apos;s latest textbook in the Library and adds its chapters and lessons. Students then see them under Lessons, and
        teachers use them for uploads, doubts and the AI. {last ?? "Not filled from a textbook yet."}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={() => read(false)} disabled={pending}>
          {pending && !preview ? "Reading…" : "Read contents page"}
        </Button>
        <Button type="button" variant="ghost" onClick={() => read(true)} disabled={pending}>
          Read with AI
        </Button>
      </div>
      {note && <p className={`text-sm ${note.ok ? "text-success" : "text-red-600"}`}>{note.text}</p>}
      {preview && (
        <div className="chat-unfold space-y-3 rounded-xl border border-line bg-bg p-4">
          <p className="text-sm">
            From <span className="font-semibold">{preview.book.title}</span> ({preview.method === "ai" ? "read by AI" : "contents page"}):{" "}
            {preview.outline.chapters.length} chapters, {lessons} lessons.
          </p>
          <ol className="max-h-80 space-y-2 overflow-y-auto text-sm">
            {preview.outline.chapters.map((c, i) => (
              <li key={i}>
                <p className="font-semibold">{c.title}</p>
                {c.lessons.length > 0 && <p className="text-muted">{c.lessons.join(" · ")}</p>}
              </li>
            ))}
          </ol>
          <div className="flex gap-2">
            <Button type="button" onClick={save} disabled={pending}>
              {pending ? "Saving…" : "Add to course"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setPreview(null)} disabled={pending}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
