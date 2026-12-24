"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { statusLabel } from "@/lib/labels";
import { setRole } from "@/app/admin/actions";

const ROLES = ["student", "teacher", "admin"];

export function RoleSelect({ userId, current }: { userId: string; current: string }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();

  const change = (role: string) => {
    setError("");
    startTransition(async () => {
      const res = await setRole(userId, role);
      if (!res.ok) { setError(res.error); return; }
      router.refresh();
    });
  };

  return (
    <div>
      <select
        value={current}
        onChange={(e) => change(e.target.value)}
        disabled={isPending}
        className="rounded-lg border border-line bg-bg px-2 py-1 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-brand disabled:opacity-50"
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>{statusLabel(r)}</option>
        ))}
      </select>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
