"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const ROLES = ["student", "teacher", "admin"];

export function RoleSelect({ userId, current }: { userId: string; current: string }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const change = (role: string) => {
    startTransition(async () => {
      const supabase = createClient();
      await supabase.from("profiles").update({ role }).eq("id", userId);
      router.refresh();
    });
  };

  return (
    <select
      value={current}
      onChange={(e) => change(e.target.value)}
      disabled={isPending}
      className="rounded-lg border border-line bg-bg px-2 py-1 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-brand disabled:opacity-50"
    >
      {ROLES.map((r) => (
        <option key={r} value={r}>{r}</option>
      ))}
    </select>
  );
}
