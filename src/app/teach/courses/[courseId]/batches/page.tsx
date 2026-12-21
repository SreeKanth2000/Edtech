import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { asc, eq, inArray } from "drizzle-orm";
import { getDb, t } from "@/db";
import { teaches } from "@/lib/permissions";
import { BatchManager } from "./batch-manager";

export const metadata: Metadata = { title: "Batches" };

export default async function BatchesPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const user = await requireRole("teacher");
  const db = getDb();
  if (!(await teaches(db, { id: user.id, role: user.role }, courseId))) notFound();

  const [course, batchRows, enrolments] = await Promise.all([
    db.select({ title: t.courses.title }).from(t.courses).where(eq(t.courses.id, courseId)).get(),
    db.select({ id: t.batches.id, name: t.batches.name }).from(t.batches).where(eq(t.batches.courseId, courseId)).orderBy(asc(t.batches.name)),
    db
      .select({ student_id: t.enrolments.studentId, full_name: t.profiles.fullName })
      .from(t.enrolments)
      .innerJoin(t.profiles, eq(t.profiles.id, t.enrolments.studentId))
      .where(eq(t.enrolments.courseId, courseId)),
  ]);
  const members = batchRows.length
    ? await db.select().from(t.batchMembers).where(inArray(t.batchMembers.batchId, batchRows.map((b) => b.id)))
    : [];
  const batches = batchRows.map((b) => ({ ...b, batch_members: members.filter((m) => m.batchId === b.id).map((m) => ({ student_id: m.studentId })) }));

  const students = enrolments.map((e) => ({ id: e.student_id, name: e.full_name || "Unnamed student" }));

  return (
    <>
      <PageHeader title="Batches" description={`${course?.title ?? ""} · group enrolled students so an assessment can go to one class only`} />
      <BatchManager
        courseId={courseId}
        students={students}
        batches={batches.map((b) => ({ id: b.id, name: b.name, members: b.batch_members.map((m) => m.student_id) }))}
      />
    </>
  );
}
