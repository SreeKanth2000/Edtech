"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addChapter } from "@/app/teach/actions";

export function AddChapterForm({ courseId }: { courseId: string }) {
  const [title, setTitle] = useState("");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();

  const submit = () => {
    if (!title.trim()) return;
    setError("");
    startTransition(async () => {
      const res = await addChapter(courseId, title);
      if (!res.ok) { setError(res.error); return; }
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
