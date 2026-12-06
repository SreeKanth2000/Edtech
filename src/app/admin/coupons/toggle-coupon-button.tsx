"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function ToggleCouponButton({ couponId, active }: { couponId: string; active: boolean }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const toggle = () => {
    startTransition(async () => {
      const supabase = createClient();
      await supabase.from("coupons").update({ active: !active }).eq("id", couponId);
      router.refresh();
    });
  };

  return (
    <button
      onClick={toggle}
      disabled={isPending}
      className={`text-xs font-semibold rounded-full px-2.5 py-0.5 transition disabled:opacity-50 ${
        active ? "bg-brand/10 text-brand-strong hover:bg-red-100 hover:text-red-600" : "bg-zinc-100 text-zinc-500 hover:bg-brand/10 hover:text-brand-strong"
      }`}
    >
      {active ? "Active" : "Inactive"}
    </button>
  );
}
