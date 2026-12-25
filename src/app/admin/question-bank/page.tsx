import type { Metadata } from "next";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import Link from "@/components/app-link";
import { EmptyState, PageHeader, StatCard } from "@/components/app-shell";
import { getDb, t } from "@/db";
import { requireRole } from "@/lib/auth";
import { kindOf } from "@/lib/bank/import";
import { AutoRefresh, PaperKindSelect, UpdateBankButtons } from "./bank-controls";

export const metadata: Metadata = { title: "Question bank" };

const fmt = (n: number) => n.toLocaleString("en-IN");
const when = (d: Date | null) =>
  d ? d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "—";

export default async function QuestionBankPage() {
  await requireRole("admin");
  const db = getDb();
  const Q = t.paperQuestions;

  const [bySubject, totals, files, runs] = await Promise.all([
    db
      .select({
        programme: t.programmes.name,
        subject: t.subjects.name,
        questions: sql<number>`count(*)`,
        mcq: sql<number>`sum(case when ${Q.type} = 'mcq' then 1 else 0 end)`,
        official: sql<number>`sum(case when ${Q.answerStatus} in ('official','printed') then 1 else 0 end)`,
        suggested: sql<number>`sum(case when ${Q.answerStatus} = 'suggested' then 1 else 0 end)`,
        none: sql<number>`sum(case when ${Q.answerStatus} = 'none' then 1 else 0 end)`,
      })
      .from(Q)
      .leftJoin(t.programmes, eq(t.programmes.id, Q.programmeId))
      .leftJoin(t.subjects, eq(t.subjects.id, Q.subjectId))
      .groupBy(Q.programmeId, Q.subjectId)
      .orderBy(t.programmes.position, t.subjects.position),
    db
      .select({
        questions: sql<number>`count(*)`,
        answered: sql<number>`coalesce(sum(case when ${Q.answerStatus} in ('official','printed') then 1 else 0 end), 0)`,
        suggested: sql<number>`coalesce(sum(case when ${Q.answerStatus} = 'suggested' then 1 else 0 end), 0)`,
      })
      .from(Q)
      .get(),
    db
      .select({
        id: t.courseResources.id,
        title: t.courseResources.title,
        fileName: t.courseResources.fileName,
        paperKind: t.courseResources.paperKind,
        bankedAt: t.courseResources.bankedAt,
        bankCount: t.courseResources.bankCount,
        courseTitle: t.courses.title,
        courseId: t.courses.id,
      })
      .from(t.courseResources)
      .innerJoin(t.courses, eq(t.courses.id, t.courseResources.courseId))
      .where(and(eq(t.courseResources.status, "ready"), or(sql`${t.courseResources.paperKind} is not null`, isNull(t.courseResources.bankedAt))))
      .orderBy(t.courses.title, t.courseResources.title),
    db
      .select({ id: t.bankImports.id, status: t.bankImports.status, files: t.bankImports.files, filesDone: t.bankImports.filesDone, questions: t.bankImports.questions, answers: t.bankImports.answers, message: t.bankImports.message, createdAt: t.bankImports.createdAt, finishedAt: t.bankImports.finishedAt, by: t.profiles.fullName })
      .from(t.bankImports)
      .leftJoin(t.profiles, eq(t.profiles.id, t.bankImports.requestedBy))
      .orderBy(desc(t.bankImports.createdAt))
      .limit(8),
  ]);

  // Papers (by type or by name), and files not read yet whose names look like papers.
  const papers = files
    .map((f) => ({ ...f, kind: kindOf(f) }))
    .filter((f) => f.kind || f.paperKind);
  const running = runs.some((r) => r.status === "queued" || r.status === "running");
  const n = (v: unknown) => Number(v ?? 0);

  return (
    <>
      <AutoRefresh active={running} />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title="Question bank"
          description="Questions read from the past papers, mark schemes and MCQ files in the Resource Library. Teachers build quizzes and papers from it in Quizzes → Paper maker. No AI is used."
        />
        <UpdateBankButtons running={running} />
      </div>

      <div className="mb-8 grid gap-3 sm:grid-cols-3">
        <StatCard index={0} label="Questions in the bank" value={fmt(n(totals?.questions))} note={`From ${fmt(papers.filter((p) => p.kind !== "mark_scheme").length)} paper files`} />
        <StatCard index={1} label="With an official or printed answer" value={fmt(n(totals?.answered))} note="From mark schemes and answer lists" />
        <StatCard index={2} label="Suggested answers to check" value={fmt(n(totals?.suggested))} note="Shown with * until a mark scheme replaces them" />
      </div>

      <div className="space-y-10">
        <section className="rise-in">
          <h2 className="mb-3 font-display text-xl font-semibold">By subject</h2>
          {bySubject.length === 0 ? (
            <EmptyState
              title="The bank is empty"
              body="Upload past papers, mark schemes or topic-wise MCQ files to a course's Resources, then click Update question bank."
            />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                    <th className="px-4 py-3 font-semibold">Subject</th>
                    <th className="px-4 py-3 text-right font-semibold">Questions</th>
                    <th className="px-4 py-3 text-right font-semibold">Of which MCQs</th>
                    <th className="px-4 py-3 text-right font-semibold">Answered</th>
                    <th className="px-4 py-3 text-right font-semibold">Suggested *</th>
                    <th className="px-4 py-3 text-right font-semibold">No answer yet</th>
                  </tr>
                </thead>
                <tbody>
                  {bySubject.map((r) => (
                    <tr key={`${r.programme}-${r.subject}`} className="border-b border-line transition-colors last:border-0 hover:bg-line/20">
                      <td className="px-4 py-2.5 font-medium">{[r.programme, r.subject].filter(Boolean).join(" ") || "Untagged files"}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{fmt(n(r.questions))}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted">{fmt(n(r.mcq))}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{fmt(n(r.official))}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{fmt(n(r.suggested))}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted">{fmt(n(r.none))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rise-in">
          <h2 className="mb-1 font-display text-xl font-semibold">Paper files</h2>
          <p className="mb-3 max-w-2xl text-sm text-muted">
            The type comes from the file name (for example <code>0455_s23_qp_12.pdf</code> and <code>0455_s23_ms_12.pdf</code> pair up
            automatically). Change it here if a name doesn&apos;t say.
          </p>
          {papers.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line bg-surface px-4 py-6 text-center text-sm text-muted">No paper files in the library yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                    <th className="px-4 py-3 font-semibold">File</th>
                    <th className="px-4 py-3 font-semibold">Course</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 text-right font-semibold">In the bank</th>
                    <th className="px-4 py-3 font-semibold">Read</th>
                  </tr>
                </thead>
                <tbody>
                  {papers.map((f) => (
                    <tr key={f.id} className="border-b border-line transition-colors last:border-0 hover:bg-line/20">
                      <td className="px-4 py-2.5">
                        <p className="font-medium">{f.title}</p>
                        <p className="text-xs text-muted">{f.fileName}</p>
                      </td>
                      <td className="px-4 py-2.5">
                        <Link href={`/admin/courses/${f.courseId}`} className="hover:text-brand-strong">
                          {f.courseTitle}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5">
                        <PaperKindSelect resourceId={f.id} kind={f.paperKind ?? f.kind} label={f.title} />
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {f.bankedAt ? `${fmt(f.bankCount)} ${(f.paperKind ?? f.kind) === "mark_scheme" ? "answers" : "questions"}` : <span className="text-muted">Not read yet</span>}
                      </td>
                      <td className="px-4 py-2.5 text-muted">{when(f.bankedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rise-in">
          <h2 className="mb-3 font-display text-xl font-semibold">Recent updates</h2>
          {runs.length === 0 ? (
            <p className="text-sm text-muted">No updates yet.</p>
          ) : (
            <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
              {runs.map((r) => (
                <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3 text-sm">
                  <span>
                    <span className="font-medium">{when(r.createdAt)}</span>
                    <span className="text-muted"> · by {r.by ?? "an admin"}</span>
                  </span>
                  <span className="tabular-nums">
                    {r.status === "done" ? "Done" : r.status === "failed" ? "Failed" : "Reading"} · {fmt(r.filesDone)} of {fmt(r.files)} files · {fmt(r.questions)} questions · {fmt(r.answers)} answers
                  </span>
                  {r.message && <p className="w-full whitespace-pre-line text-xs text-red-600">Skipped: {r.message}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
