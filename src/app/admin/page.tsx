import type { Metadata } from "next";
import Link from "@/components/app-link";
import { PageHeader, StatCard } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { formatINR } from "@/lib/money";
import { asc, count, eq, isNull, sum } from "drizzle-orm";
import { getDb, t } from "@/db";

export const metadata: Metadata = { title: "Admin overview" };

export default async function AdminOverview() {
  await requireRole("admin");
  const db = await getDb();

  const [[{ students }], [{ teachers }], [{ published }], [{ enrolments }], [{ revenue }], awaiting] = await Promise.all([
    db.select({ students: count() }).from(t.profiles).where(eq(t.profiles.role, "student")),
    db.select({ teachers: count() }).from(t.profiles).where(eq(t.profiles.role, "teacher")),
    db.select({ published: count() }).from(t.courses).where(eq(t.courses.status, "published")),
    db.select({ enrolments: count() }).from(t.enrolments),
    db.select({ revenue: sum(t.orders.amountPaise) }).from(t.orders).where(eq(t.orders.status, "paid")),
    // Students with no teacher: no batch yet, or a batch without a teacher, so their doubts are waiting.
    db
      .select({ courseId: t.courses.id, course: t.courses.title, student: t.profiles.fullName, since: t.enrolments.createdAt })
      .from(t.enrolments)
      .innerJoin(t.courses, eq(t.courses.id, t.enrolments.courseId))
      .innerJoin(t.profiles, eq(t.profiles.id, t.enrolments.studentId))
      .leftJoin(t.batches, eq(t.batches.id, t.enrolments.batchId))
      .where(isNull(t.batches.teacherId))
      .orderBy(asc(t.enrolments.createdAt))
      .limit(200),
  ]);
  const byCourse = new Map<string, { title: string; names: string[] }>();
  for (const a of awaiting) {
    const entry = byCourse.get(a.courseId) ?? { title: a.course, names: [] };
    entry.names.push(a.student || "Student");
    byCourse.set(a.courseId, entry);
  }

  const revenuePaise = Number(revenue ?? 0);

  return (
    <>
      <PageHeader title="Overview" description="The academy at a glance." />
      {awaiting.length > 0 && (
        <section role="alert" className="mb-6 rounded-2xl border border-danger/30 bg-danger/5 p-5 space-y-3">
          <h2 className="font-semibold text-danger">
            {awaiting.length} student{awaiting.length === 1 ? " is" : "s are"} awaiting a teacher
          </h2>
          <p className="text-sm text-muted">These students have no batch teacher, so their doubts can&apos;t be answered yet. Assign a teacher to the course or give the batch a teacher.</p>
          <ul className="space-y-2 text-sm">
            {[...byCourse.entries()].map(([id, c]) => (
              <li key={id} className="flex flex-wrap items-baseline justify-between gap-2">
                <span>
                  <span className="font-medium">{c.title}</span>
                  <span className="text-muted">
                    {" · "}
                    {c.names.slice(0, 3).join(", ")}
                    {c.names.length > 3 ? ` and ${c.names.length - 3} more` : ""}
                  </span>
                </span>
                <Link href={`/admin/courses/${id}`} className="font-semibold text-brand-strong hover:underline">
                  Fix on the course page →
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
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
