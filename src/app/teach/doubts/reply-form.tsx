"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function ReplyForm({ doubtId, teacherId }: { doubtId: string; teacherId: string }) {
  const [body, setBody] = useState("");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();

  const submit = () => {
    if (!body.trim()) return;
    setError("");
    startTransition(async () => {
      const supabase = createClient();
      const { error: replyErr } = await supabase.from("doubt_replies").insert({
        doubt_id: doubtId,
        author_id: teacherId,
        body: body.trim(),
      });
      if (replyErr) { setError(replyErr.message); return; }
      // Mark doubt as answered
      await supabase.from("doubts").update({ status: "answered" }).eq("id", doubtId);
      setBody("");
      router.refresh();
    });
  };

  return (
    <div className="border-t border-line pt-3 space-y-2">
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Write your reply…"
        rows={2}
        className="w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-brand"
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        onClick={submit}
        disabled={isPending || !body.trim()}
        className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
      >
        {isPending ? "Sending…" : "Reply and mark answered"}
      </button>
    </div>
  );
}
