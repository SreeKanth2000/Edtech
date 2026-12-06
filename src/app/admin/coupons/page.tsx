import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CreateCouponForm } from "./create-coupon-form";
import { ToggleCouponButton } from "./toggle-coupon-button";

export const metadata: Metadata = { title: "Coupons" };

export default async function AdminCoupons() {
  await requireRole("admin");
  const supabase = await createClient();

  const { data: coupons } = await supabase
    .from("coupons")
    .select("id, code, percent_off, amount_off_paise, valid_until, max_uses, used_count, active")
    .order("created_at", { ascending: false });

  return (
    <>
      <PageHeader title="Coupons" description={`${coupons?.length ?? 0} total`} />

      <div className="mb-8 rounded-2xl border border-line bg-surface p-6">
        <h2 className="mb-4 font-semibold">Create coupon</h2>
        <CreateCouponForm />
      </div>

      <div className="rounded-2xl border border-line bg-surface overflow-hidden">
        <table className="w-full text-sm">
          <thead className="border-b border-line bg-line/30">
            <tr>
              <th className="px-5 py-3 text-left font-semibold">Code</th>
              <th className="px-5 py-3 text-left font-semibold">Discount</th>
              <th className="px-5 py-3 text-left font-semibold hidden sm:table-cell">Uses</th>
              <th className="px-5 py-3 text-left font-semibold hidden md:table-cell">Expires</th>
              <th className="px-5 py-3 text-left font-semibold">Active</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {(coupons ?? []).map((c) => (
              <tr key={c.id} className="hover:bg-line/20">
                <td className="px-5 py-3 font-mono font-semibold">{c.code}</td>
                <td className="px-5 py-3">
                  {c.percent_off != null ? `${c.percent_off}%` : c.amount_off_paise != null ? `₹${c.amount_off_paise / 100}` : "—"}
                </td>
                <td className="px-5 py-3 text-muted hidden sm:table-cell">
                  {c.used_count ?? 0}{c.max_uses != null ? ` / ${c.max_uses}` : ""}
                </td>
                <td className="px-5 py-3 text-muted hidden md:table-cell">
                  {c.valid_until ? new Date(c.valid_until).toLocaleDateString() : "No expiry"}
                </td>
                <td className="px-5 py-3">
                  <ToggleCouponButton couponId={c.id} active={c.active ?? false} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
