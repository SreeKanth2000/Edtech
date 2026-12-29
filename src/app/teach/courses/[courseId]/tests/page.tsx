import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound, redirect } from "next/navigation";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { and, count, desc, eq } from "drizzle-orm";
import { getDb, t as T } from "@/db";
import { teaches } from "@/lib/permissions";
import { kindLabel } from "@/lib/assessment-kinds";
import { statusLabel } from "@/lib/labels";
import { AiDrafts, loadAiSection } from "../assistant/ai-section";
import { ChatCta, chatHref } from "../chat/link";
import { PublishedTests } from "@/components/published-tests";
import { publishedTests } from "@/lib/data/published-tests";

export const metadata: Metadata = { title: "Tests/Assessments" };

/**
 * Quizzes, tests and assessments: one builder, one grading flow. New quiz and
 * test drafts are made in the course chat; a draft becomes a quiz here when
 * the teacher approves it (or saves it into the builder).
 */
export default async function QuizzesPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ draft?: string; generate?: string; chapter?: string; batch?: string; status?: string }>;
}) {
  const [{ courseId }, { draft, generate, chapter, batch, status }] = await Promise.all([params, searchParams]);
  // The old "Generate" links (e.g. a unit's "Generate assessment") open the course chat.
  if (generate === "1") redirect(chatHref(courseId, "test", { chapter }));
  const user = await requireRole("teacher");
  const db = getDb();
  // Only a teacher assigned to this course.
  if (!(await teaches(db, { id: user.id, role: user.role }, courseId))) notFound();

  const A = T.assessments;
  const base = `/teach/courses/${courseId}`;
  const [course, rows, qCounts, aCounts, ai, published, batches] = await Promise.all([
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
    loadAiSection(db, user.id, courseId, ["quiz", "test"], draft, { unsavedOnly: true }),
    publishedTests(db, user.id, { course: courseId, batch, status }),
    db.select({ id: T.batches.id, name: T.batches.name }).from(T.batches).where(and(eq(T.batches.courseId, courseId), eq(T.batches.teacherId, user.id))),
  ]);
  const qBy = new Map(qCounts.map((r) => [r.id, r.n]));
  const aBy = new Map(aCounts.map((r) => [r.id, r.n]));
  // Drafts here; everything published is in the list below (with its batches, times and status).
  const assessments = rows.filter((r) => r.status !== "published").map((r) => ({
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
      <nav className="mb-4 text-sm text-muted">
        <Link href={base} className="hover:text-ink">← {course?.title ?? "Course"}</Link>
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title="Tests/Assessments" description="Quizzes, tests and assessments for this course: build, publish to batches, then grade the attempts." />
      </div>
      <ChatCta courseId={courseId} tool="quiz" what="a quiz or assessment" />

      {!assessments || assessments.length === 0 ? (
        published.length === 0 && !batch && !status ? (
          <EmptyState title="No tests or assessments yet" body={`Ask the course chat, e.g. "Assessment of 5 questions on elasticity", or use "Generate assessment" on a unit in Content. Each stays a draft until you publish it.`} />
        ) : (
          <p className="text-sm text-muted">No drafts. New ones from the course chat appear here until you publish them.</p>
        )
      ) : (
        <>
        <h2 className="mb-3 text-xl font-semibold">Drafts</h2>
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
                      <Link href={`/teach/courses/${courseId}/tests/${a.id}`} className="font-medium text-brand-strong hover:underline">
                        {a.title}
                      </Link>
                      <span className="ml-2 rounded-full bg-line/70 px-2 py-0.5 text-xs text-muted">{kindLabel(a.kind)}</span>
                    </td>
                    <td className="px-5 py-3 text-muted hidden sm:table-cell">{chapter?.title ?? "Whole course"}</td>
                    <td className="px-5 py-3 text-muted hidden md:table-cell">{batch?.name ?? "All batches of this course"}</td>
                    <td className="px-5 py-3">
                      <span className={`text-xs font-semibold rounded-full px-2.5 py-0.5 ${a.status === "published" ? "bg-brand/10 text-brand-strong" : "bg-zinc-100 text-zinc-600"}`}>
                        {statusLabel(a.status)}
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
        </>
      )}

      <PublishedTests rows={published} action={`${base}/tests`} batches={batches} current={{ batch, status }} />

      {(ai.drafts.length > 0 || ai.view) && (
        <section className="mt-10" aria-labelledby="ai-drafts-h">
          <h2 id="ai-drafts-h" className="mb-1 text-xl font-semibold">{ai.ai ? "AI drafts to review" : "Drafts to review"}</h2>
          <p className="mb-4 text-sm text-muted">Check and edit a draft, then save it into the builder: it joins the list above.</p>
          <AiDrafts courseId={courseId} data={ai} path={`${base}/tests`} heading="Drafts" empty={{ title: "", body: "" }} />
        </section>
      )}
    </>
  );
}
