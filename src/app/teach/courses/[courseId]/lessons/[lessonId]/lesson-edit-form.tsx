"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Lesson = {
  id: string;
  title: string;
  kind: string;
  body: string | null;
  video_playback_id: string | null;
  duration_sec: number | null;
  is_free_preview: boolean;
};

export function LessonEditForm({ lesson, courseId: _courseId }: { lesson: Lesson; courseId: string }) {
  const [title, setTitle] = useState(lesson.title);
  const [body, setBody] = useState(lesson.body ?? "");
  const [videoId, setVideoId] = useState(lesson.video_playback_id ?? "");
  const [durationSec, setDurationSec] = useState(lesson.duration_sec?.toString() ?? "");
  const [freePreview, setFreePreview] = useState(lesson.is_free_preview);
  const [isPending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  const save = () => {
    setError(""); setSaved(false);
    startTransition(async () => {
      const supabase = createClient();
      const { error: err } = await supabase.from("lessons").update({
        title: title.trim(),
        body: body || null,
        video_playback_id: videoId.trim() || null,
        duration_sec: durationSec ? parseInt(durationSec, 10) : null,
        is_free_preview: freePreview,
      }).eq("id", lesson.id);
      if (err) { setError(err.message); return; }
      setSaved(true);
      router.refresh();
    });
  };

  return (
    <div className="rounded-2xl border border-line bg-surface p-6 space-y-4">
      <h2 className="font-semibold">Lesson details</h2>

      <div className="space-y-1">
        <label className="text-sm font-medium">Title</label>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full rounded-xl border border-line bg-bg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
        />
      </div>

      {lesson.kind === "video" && (
        <>
          <div className="space-y-1">
            <label className="text-sm font-medium">Cloudflare Stream video ID</label>
            <input
              value={videoId}
              onChange={(e) => setVideoId(e.target.value)}
              placeholder="e.g. a4edc3f2b1…"
              className="w-full rounded-xl border border-line bg-bg px-4 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand"
            />
            <p className="text-xs text-muted">The UID from Cloudflare Stream, not the full URL.</p>
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Duration (seconds)</label>
            <input
              type="number"
              value={durationSec}
              onChange={(e) => setDurationSec(e.target.value)}
              className="w-40 rounded-xl border border-line bg-bg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
        </>
      )}

      <div className="space-y-1">
        <label className="text-sm font-medium">
          {lesson.kind === "notes" ? "Notes (HTML or plain text)" : "Body / description"}
        </label>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={8}
          className="w-full rounded-xl border border-line bg-bg px-4 py-3 text-sm font-mono resize-y focus:outline-none focus:ring-2 focus:ring-brand"
        />
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={freePreview}
          onChange={(e) => setFreePreview(e.target.checked)}
          className="rounded"
        />
        Free preview (visible without enrolment)
      </label>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {saved && <p className="text-sm text-brand-strong">Saved.</p>}

      <button
        onClick={save}
        disabled={isPending}
        className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
      >
        {isPending ? "Saving…" : "Save lesson"}
      </button>
    </div>
  );
}
