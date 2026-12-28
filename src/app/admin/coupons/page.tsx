import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { desc } from "drizzle-orm";
import { getDb, t } from "@/db";
import { CreateCouponForm } from "./create-coupon-form";
import { ToggleCouponButton } from "./toggle-coupon-button";
import { When } from "@/components/when";

export const metadata: Metadata = { title: "Coupons" };

export default async function AdminCoupons() {
  await requireRole("admin");
  const db = await getDb();

  const coupons = await db.select().from(t.coupons).orderBy(desc(t.coupons.createdAt));

  return (
    <>
      <PageHeader title="Coupons" description={`${coupons.length} total`} />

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
            {coupons.map((c) => (
              <tr key={c.id} className="hover:bg-line/20">
                <td className="px-5 py-3 font-mono font-semibold">{c.code}</td>
                <td className="px-5 py-3">
                  {c.percentOff != null ? `${c.percentOff}%` : c.amountOffPaise != null ? `₹${c.amountOffPaise / 100}` : "—"}
                </td>
                <td className="px-5 py-3 text-muted hidden sm:table-cell">
                  {c.usedCount}{c.maxUses != null ? ` / ${c.maxUses}` : ""}
                </td>
                <td className="px-5 py-3 text-muted hidden md:table-cell">
                  <When date={c.validUntil} fallback="No expiry" />
                </td>
                <td className="px-5 py-3">
                  <ToggleCouponButton couponId={c.id} active={c.active} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
