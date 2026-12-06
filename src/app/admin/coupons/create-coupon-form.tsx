"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function CreateCouponForm() {
  const [code, setCode] = useState("");
  const [discountType, setDiscountType] = useState<"percent" | "amount">("percent");
  const [discountValue, setDiscountValue] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const submit = () => {
    if (!code.trim() || !discountValue) { setError("Code and discount are required."); return; }
    setError("");
    startTransition(async () => {
      const supabase = createClient();
      const payload: Record<string, unknown> = {
        code: code.trim().toUpperCase(),
        active: true,
      };
      if (discountType === "percent") payload.percent_off = parseInt(discountValue, 10);
      else payload.amount_off_paise = parseFloat(discountValue) * 100;
      if (maxUses) payload.max_uses = parseInt(maxUses, 10);
      if (validUntil) payload.valid_until = validUntil;

      const { error: err } = await supabase.from("coupons").insert(payload);
      if (err) { setError(err.message); return; }
      setCode(""); setDiscountValue(""); setMaxUses(""); setValidUntil("");
      router.refresh();
    });
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
      <div className="space-y-1">
        <label className="text-xs font-semibold">Code</label>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="SAVE20"
          className="w-full rounded-xl border border-line bg-bg px-4 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand"
        />
      </div>
      <div className="space-y-1">
        <label className="text-xs font-semibold">Discount type</label>
        <select
          value={discountType}
          onChange={(e) => setDiscountType(e.target.value as "percent" | "amount")}
          className="w-full rounded-xl border border-line bg-bg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
        >
          <option value="percent">Percentage off</option>
          <option value="amount">Fixed amount off (₹)</option>
        </select>
      </div>
      <div className="space-y-1">
        <label className="text-xs font-semibold">{discountType === "percent" ? "Percent off (1–100)" : "Amount off (₹)"}</label>
        <input
          type="number"
          value={discountValue}
          onChange={(e) => setDiscountValue(e.target.value)}
          placeholder={discountType === "percent" ? "20" : "500"}
          className="w-full rounded-xl border border-line bg-bg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
        />
      </div>
      <div className="space-y-1">
        <label className="text-xs font-semibold">Max uses (optional)</label>
        <input
          type="number"
          value={maxUses}
          onChange={(e) => setMaxUses(e.target.value)}
          placeholder="100"
          className="w-full rounded-xl border border-line bg-bg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
        />
      </div>
      <div className="space-y-1 sm:col-span-2">
        <label className="text-xs font-semibold">Valid until (optional)</label>
        <input
          type="date"
          value={validUntil}
          onChange={(e) => setValidUntil(e.target.value)}
          className="rounded-xl border border-line bg-bg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
        />
      </div>
      {error && <p className="text-sm text-red-600 col-span-full">{error}</p>}
      <button
        onClick={submit}
        disabled={isPending}
        className="col-span-full w-fit rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
      >
        {isPending ? "Creating…" : "Create coupon"}
      </button>
    </div>
  );
}
