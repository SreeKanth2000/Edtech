"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function PromoteForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const promote = () => {
    if (!email.trim()) return;
    setError(""); setDone("");
    startTransition(async () => {
      const supabase = createClient();
      const { data, error: err } = await supabase
        .from("profiles")
        .update({ role: "teacher" })
        .eq("email", email.trim().toLowerCase())
        .select("full_name")
        .single();
      if (err || !data) { setError("User not found or error: " + (err?.message ?? "unknown")); return; }
      setDone(`${data.full_name ?? email} is now a teacher.`);
      setEmail("");
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-2 max-w-sm">
      <input
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="user@example.com"
        className="rounded-xl border border-line bg-bg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
      />
      {error && <p className="text-xs text-red-600">{error}</p>}
      {done && <p className="text-xs text-brand-strong">{done}</p>}
      <button
        onClick={promote}
        disabled={!email.trim() || isPending}
        className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition w-fit"
      >
        {isPending ? "Promoting…" : "Promote to teacher"}
      </button>
    </div>
  );
}
