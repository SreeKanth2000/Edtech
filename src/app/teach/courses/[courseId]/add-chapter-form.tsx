"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function AddChapterForm({ courseId, nextPosition }: { courseId: string; nextPosition: number }) {
  const [title, setTitle] = useState("");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();

  const submit = () => {
    if (!title.trim()) return;
    setError("");
    startTransition(async () => {
      const supabase = createClient();
      const { error: err } = await supabase.from("chapters").insert({
        course_id: courseId,
        title: title.trim(),
        position: nextPosition,
      });
      if (err) { setError(err.message); return; }
      setTitle("");
      router.refresh();
    });
  };

  return (
    <div className="flex gap-2">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && submit()}
        placeholder="Chapter title…"
        className="flex-1 rounded-xl border border-line bg-bg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
      />
      <button
        onClick={submit}
        disabled={isPending || !title.trim()}
        className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
      >
        {isPending ? "Adding…" : "Add chapter"}
      </button>
      {error && <p className="text-sm text-red-600 self-center">{error}</p>}
    </div>
  );
}
