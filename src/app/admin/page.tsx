import type { Metadata } from "next";
import { PageHeader, StatCard } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { formatINR } from "@/lib/money";
import { count, eq, sum } from "drizzle-orm";
import { getDb, t } from "@/db";

export const metadata: Metadata = { title: "Admin overview" };

export default async function AdminOverview() {
  await requireRole("admin");
  const db = await getDb();

  const [[{ students }], [{ teachers }], [{ published }], [{ enrolments }], [{ revenue }]] = await Promise.all([
    db.select({ students: count() }).from(t.profiles).where(eq(t.profiles.role, "student")),
    db.select({ teachers: count() }).from(t.profiles).where(eq(t.profiles.role, "teacher")),
    db.select({ published: count() }).from(t.courses).where(eq(t.courses.status, "published")),
    db.select({ enrolments: count() }).from(t.enrolments),
    db.select({ revenue: sum(t.orders.amountPaise) }).from(t.orders).where(eq(t.orders.status, "paid")),
  ]);

  const revenuePaise = Number(revenue ?? 0);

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
