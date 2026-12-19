import type { Metadata } from "next";
import { PageHeader, StatCard } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Admin overview" };

export default async function AdminOverview() {
  await requireRole("admin");
  const supabase = await createClient(); // admin passes every RLS policy

  const count = (table: string, filter?: [string, string]) => {
    let q = supabase.from(table).select("*", { count: "exact", head: true });
    if (filter) q = q.eq(filter[0], filter[1]);
    return q.then((r) => r.count ?? 0);
  };

  const [students, teachers, published, enrolments, paidOrders] = await Promise.all([
    count("profiles", ["role", "student"]),
    count("profiles", ["role", "teacher"]),
    count("courses", ["status", "published"]),
    count("enrolments"),
    supabase.from("orders").select("amount_paise").eq("status", "paid"),
  ]);

  const revenuePaise = (paidOrders.data ?? []).reduce((sum, o) => sum + o.amount_paise, 0);

  return (
    <>
      <PageHeader title="Overview" description="The academy at a glance." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard index={0} label="Revenue (incl. GST)" value={formatINR(revenuePaise)} note="All paid orders" />
        <StatCard index={1} label="Students" value={students} />
        <StatCard index={2} label="Teachers" value={teachers} />
        <StatCard index={3} label="Published courses" value={published} />
        <StatCard index={4} label="Enrolments" value={enrolments} />
      </div>
    </>
  );
}
