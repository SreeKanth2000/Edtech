"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Quizzes are now assessments (Generate assessment); existing quiz lessons stay as they are.
const KINDS = ["video", "notes", "assignment"] as const;

export function AddLessonForm({ courseId, chapterId }: { courseId: string; chapterId: string }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<typeof KINDS[number]>("video");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();

  const submit = () => {
    if (!title.trim()) return;
    setError("");
    startTransition(async () => {
      const supabase = createClient();
      const { error: err } = await supabase.from("lessons").insert({
        chapter_id: chapterId,
        course_id: courseId,
        title: title.trim(),
        kind,
        position: 999, // server sorts; teacher can reorder later
      });
      if (err) { setError(err.message); return; }
      setTitle(""); setOpen(false);
      router.refresh();
    });
  };

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="text-sm font-semibold text-brand-strong hover:underline">
        + Add lesson
      </button>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder="Lesson title…"
          autoFocus
          className="flex-1 rounded-xl border border-line bg-bg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
        />
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof KINDS[number])}
          className="rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
        >
          {KINDS.map((k) => (
            <option key={k} value={k}>{k.charAt(0).toUpperCase() + k.slice(1)}</option>
          ))}
        </select>
      </div>
      <div className="flex gap-2">
        <button
          onClick={submit}
          disabled={isPending || !title.trim()}
          className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
        >
          {isPending ? "Adding…" : "Add lesson"}
        </button>
        <button onClick={() => setOpen(false)} className="text-sm text-muted hover:text-ink">Cancel</button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
