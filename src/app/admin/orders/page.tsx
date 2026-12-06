import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Orders" };

const STATUS_STYLES: Record<string, string> = {
  created: "bg-zinc-100 text-zinc-600",
  paid: "bg-brand/10 text-brand-strong",
  failed: "bg-red-100 text-red-600",
  refunded: "bg-amber-100 text-amber-700",
};

export default async function AdminOrders() {
  await requireRole("admin");
  const supabase = await createClient();

  const { data: orders } = await supabase
    .from("orders")
    .select(`
      id, amount_paise, gst_paise, status, created_at, razorpay_order_id,
      user:profiles!orders_user_id_fkey(full_name, email),
      course:courses!orders_course_id_fkey(title)
    `)
    .order("created_at", { ascending: false })
    .limit(200);

  const total = (orders ?? []).filter((o) => o.status === "paid")
    .reduce((s, o) => s + (o.amount_paise ?? 0) + (o.gst_paise ?? 0), 0);

  return (
    <>
      <PageHeader
        title="Orders"
        description={`${orders?.length ?? 0} orders · ₹${(total / 100).toFixed(0)} collected`}
      />
      <div className="rounded-2xl border border-line bg-surface overflow-hidden">
        <table className="w-full text-sm">
          <thead className="border-b border-line bg-line/30">
            <tr>
              <th className="px-5 py-3 text-left font-semibold">User</th>
              <th className="px-5 py-3 text-left font-semibold hidden sm:table-cell">Course</th>
              <th className="px-5 py-3 text-left font-semibold">Amount</th>
              <th className="px-5 py-3 text-left font-semibold">Status</th>
              <th className="px-5 py-3 text-left font-semibold hidden lg:table-cell">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {(orders ?? []).map((o) => {
              const user = (Array.isArray(o.user) ? o.user[0] : o.user) as { full_name: string | null; email: string | null } | null;
              const course = (Array.isArray(o.course) ? o.course[0] : o.course) as { title: string } | null;
              const amount = ((o.amount_paise ?? 0) + (o.gst_paise ?? 0)) / 100;
              return (
                <tr key={o.id} className="hover:bg-line/20">
                  <td className="px-5 py-3">
                    <p className="font-medium">{user?.full_name ?? "—"}</p>
                    <p className="text-xs text-muted">{user?.email ?? ""}</p>
                  </td>
                  <td className="px-5 py-3 text-muted hidden sm:table-cell">{course?.title ?? "—"}</td>
                  <td className="px-5 py-3 font-medium">₹{amount.toFixed(0)}</td>
                  <td className="px-5 py-3">
                    <span className={`text-xs font-semibold rounded-full px-2.5 py-0.5 ${STATUS_STYLES[o.status] ?? ""}`}>
                      {o.status}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-muted hidden lg:table-cell">
                    {new Date(o.created_at).toLocaleDateString()}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
