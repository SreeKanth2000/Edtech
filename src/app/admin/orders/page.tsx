import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { desc, eq } from "drizzle-orm";
import { statusLabel } from "@/lib/labels";
import { getDb, t } from "@/db";
import { When } from "@/components/when";

export const metadata: Metadata = { title: "Orders" };

const STATUS_STYLES: Record<string, string> = {
  created: "bg-zinc-100 text-zinc-600",
  paid: "bg-brand/10 text-brand-strong",
  failed: "bg-red-100 text-red-600",
  refunded: "bg-amber-100 text-amber-700",
};

export default async function AdminOrders() {
  await requireRole("admin");
  const db = await getDb();

  const orders = await db
    .select({
      id: t.orders.id,
      amountPaise: t.orders.amountPaise,
      gstPaise: t.orders.gstPaise,
      status: t.orders.status,
      createdAt: t.orders.createdAt,
      userName: t.profiles.fullName,
      userEmail: t.user.email,
      courseTitle: t.courses.title,
    })
    .from(t.orders)
    .leftJoin(t.profiles, eq(t.profiles.id, t.orders.userId))
    .leftJoin(t.user, eq(t.user.id, t.orders.userId))
    .leftJoin(t.courses, eq(t.courses.id, t.orders.courseId))
    .orderBy(desc(t.orders.createdAt))
    .limit(200);

  const total = orders.filter((o) => o.status === "paid").reduce((s, o) => s + o.amountPaise + o.gstPaise, 0);

  return (
    <>
      <PageHeader
        title="Orders"
        description={`${orders.length} orders · ₹${(total / 100).toFixed(0)} collected`}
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
            {orders.map((o) => {
              const amount = (o.amountPaise + o.gstPaise) / 100;
              const email = o.userEmail && !o.userEmail.endsWith("@phone.invalid") ? o.userEmail : "";
              return (
                <tr key={o.id} className="hover:bg-line/20">
                  <td className="px-5 py-3">
                    <p className="font-medium">{o.userName || "—"}</p>
                    <p className="text-xs text-muted">{email}</p>
                  </td>
                  <td className="px-5 py-3 text-muted hidden sm:table-cell">{o.courseTitle ?? "—"}</td>
                  <td className="px-5 py-3 font-medium">₹{amount.toFixed(0)}</td>
                  <td className="px-5 py-3">
                    <span className={`text-xs font-semibold rounded-full px-2.5 py-0.5 ${STATUS_STYLES[o.status] ?? ""}`}>
                      {statusLabel(o.status)}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-muted hidden lg:table-cell">
                    <When date={o.createdAt} />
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
