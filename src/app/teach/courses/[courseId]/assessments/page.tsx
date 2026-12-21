import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { count, desc, eq } from "drizzle-orm";
import { getDb, t as T } from "@/db";
import { teaches } from "@/lib/permissions";

export const metadata: Metadata = { title: "Assessments" };

export default async function AssessmentsPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const user = await requireRole("teacher");
  const db = getDb();
  // Only a teacher assigned to this course.
  if (!(await teaches(db, { id: user.id, role: user.role }, courseId))) notFound();

  const A = T.assessments;
  const [course, rows, qCounts, aCounts] = await Promise.all([
    db.select({ title: T.courses.title }).from(T.courses).where(eq(T.courses.id, courseId)).get(),
    db
      .select({ id: A.id, title: A.title, kind: A.kind, status: A.status, created_at: A.createdAt, chapter_title: T.chapters.title, batch_name: T.batches.name })
      .from(A)
      .innerJoin(T.chapters, eq(T.chapters.id, A.chapterId))
      .leftJoin(T.batches, eq(T.batches.id, A.batchId))
      .where(eq(A.courseId, courseId))
      .orderBy(desc(A.createdAt)),
    db
      .select({ id: T.assessmentQuestions.assessmentId, n: count() })
      .from(T.assessmentQuestions)
      .innerJoin(A, eq(A.id, T.assessmentQuestions.assessmentId))
      .where(eq(A.courseId, courseId))
      .groupBy(T.assessmentQuestions.assessmentId),
    db
      .select({ id: T.assessmentAttempts.assessmentId, n: count() })
      .from(T.assessmentAttempts)
      .innerJoin(A, eq(A.id, T.assessmentAttempts.assessmentId))
      .where(eq(A.courseId, courseId))
      .groupBy(T.assessmentAttempts.assessmentId),
  ]);
  const qBy = new Map(qCounts.map((r) => [r.id, r.n]));
  const aBy = new Map(aCounts.map((r) => [r.id, r.n]));
  const assessments = rows.map((r) => ({
    ...r,
    created_at: r.created_at.toISOString(),
    chapter: { title: r.chapter_title },
    batch: r.batch_name ? { name: r.batch_name } : null,
    assessment_questions: [{ count: qBy.get(r.id) ?? 0 }],
    assessment_attempts: [{ count: aBy.get(r.id) ?? 0 }],
  }));

  const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <PageHeader title="Assessments" description={course?.title ?? ""} />
        <Link
          href={`/teach/courses/${courseId}/assessments/new`}
          className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand/90 transition"
        >
          New assessment
        </Link>
      </div>

      {!assessments || assessments.length === 0 ? (
        <EmptyState title="No assessments yet" body="Create a quiz or test for a section, by hand or generated from its lessons. It stays a draft until you publish it." />
      ) : (
        <div className="rounded-2xl border border-line bg-surface overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-line/30">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">Title</th>
                <th className="px-5 py-3 text-left font-semibold hidden sm:table-cell">Section</th>
                <th className="px-5 py-3 text-left font-semibold hidden md:table-cell">For</th>
                <th className="px-5 py-3 text-left font-semibold">Status</th>
                <th className="px-5 py-3 text-left font-semibold hidden md:table-cell">Questions</th>
                <th className="px-5 py-3 text-left font-semibold hidden md:table-cell">Attempts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {assessments.map((a) => {
                const chapter = one(a.chapter as { title: string } | { title: string }[] | null);
                const batch = one(a.batch as { name: string } | { name: string }[] | null);
                const qCount = one(a.assessment_questions as { count: number }[] | null)?.count ?? 0;
                const attempts = one(a.assessment_attempts as { count: number }[] | null)?.count ?? 0;
                return (
                  <tr key={a.id} className="hover:bg-line/20">
                    <td className="px-5 py-3">
                      <Link href={`/teach/courses/${courseId}/assessments/${a.id}`} className="font-medium text-brand-strong hover:underline">
                        {a.title}
                      </Link>
                      <span className="ml-2 text-xs text-muted">{a.kind}</span>
                    </td>
                    <td className="px-5 py-3 text-muted hidden sm:table-cell">{chapter?.title ?? "—"}</td>
                    <td className="px-5 py-3 text-muted hidden md:table-cell">{batch?.name ?? "All students"}</td>
                    <td className="px-5 py-3">
                      <span className={`text-xs font-semibold rounded-full px-2.5 py-0.5 ${a.status === "published" ? "bg-brand/10 text-brand-strong" : "bg-zinc-100 text-zinc-600"}`}>
                        {a.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-muted hidden md:table-cell">{qCount}</td>
                    <td className="px-5 py-3 text-muted hidden md:table-cell">{attempts}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
