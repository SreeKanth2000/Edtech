import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { EmptyState, PageHeader, StatCard } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { getCatalogue } from "@/lib/programmes";
import { courseContext } from "@/lib/course-label";
import { teaches } from "@/lib/permissions";
import { teacherRoster } from "@/lib/data/roster";
import { mobileForInput, SYLLABUSES } from "@/lib/profile-fields";
import { AssistantForm } from "./assistant/assistant-form";
import { generateLabel, loadAiSection } from "./assistant/ai-section";
import { isAiGeneration } from "@/lib/ai-mode";
import { DraftEditor } from "./assistant/draft-editor";
import { AskPanel } from "./ask-panel";

export const metadata: Metadata = { title: "Course" };

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-line text-muted",
  review: "bg-amber-100 text-amber-700",
  published: "bg-brand/10 text-brand-strong",
  archived: "bg-line text-muted",
};

const phone = (e164: string | null) => (e164 ? `+91 ${mobileForInput(e164)}` : null);

export default async function TeacherCourse({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ batch?: string; ask?: string }>;
}) {
  const [{ courseId }, { batch, ask }] = await Promise.all([params, searchParams]);
  const user = await requireRole("teacher");
  const db = getDb();

  // Only a teacher assigned to this course.
  if (!(await teaches(db, { id: user.id, role: user.role }, courseId))) notFound();
  const course = await db
    .select({ title: t.courses.title, status: t.courses.status, subject: t.courses.subject, offeringId: t.courses.offeringId, level: t.courses.level })
    .from(t.courses)
    .where(eq(t.courses.id, courseId))
    .get();
  if (!course) notFound();

  const [{ batches, students, lessons }, asks] = await Promise.all([
    teacherRoster(db, user.id, courseId),
    loadAiSection(db, user.id, courseId, ["ask"], ask, { limit: 8 }),
  ]);
  // Only the teacher's own batches can be picked; anything else shows all of them.
  const active = batches.find((b) => b.id === batch) ?? null;
  const shown = active ? students.filter((s) => s.batchId === active.id) : students;
  const batchName = new Map(batches.map((b) => [b.id, b.name]));

  const waiting = shown.reduce((n, s) => n + s.waitingDoubts, 0);
  const toGrade = shown.reduce((n, s) => n + s.toGrade, 0);
  const avgProgress = shown.length && lessons ? Math.round((100 * shown.reduce((n, s) => n + s.completed, 0)) / (shown.length * lessons)) : null;
  const base = `/teach/courses/${courseId}`;

  // Every feature lives in exactly one of these; each tool has "Generate with AI" (or, without AI, "Build from your files").
  const ai = isAiGeneration();
  const gen = generateLabel(ai);
  const actions = [
    { href: `${base}/content`, label: "Content", note: "Chapters, lessons and publishing" },
    { href: `${base}/quizzes`, label: "Quizzes", note: ai ? "Quizzes, tests and assessments · Generate with AI" : "Quizzes, tests and assessments · Paper maker" },
    { href: `${base}/slides`, label: "Slides", note: `Lesson decks, PowerPoint export · ${gen}` },
    { href: `${base}/flashcards`, label: "Flashcards", note: `Revision sets for students · ${gen}` },
    { href: `${base}/notes`, label: "Notes", note: `Study notes for the course · ${gen}` },
    { href: `${base}/lesson-plans`, label: "Lesson planner", note: `Objectives, activities, homework · ${gen}` },
    { href: `${base}/resources`, label: "Resources", note: ai ? "Library books and your own files the AI works from" : "Library books, past papers and your own files" },
    { href: `/teach/grading?course=${courseId}`, label: "Grading", note: toGrade ? `${toGrade} waiting from your students` : "Nothing waiting" },
    { href: `/teach/doubts?course=${courseId}`, label: "Doubts", note: waiting ? `${waiting} waiting for your answer` : "All answered" },
  ];
  const when = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href="/teach/courses" className="hover:text-ink">← My courses</Link>
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title={course.title} description={courseContext(await getCatalogue(), course) || course.subject} />
        <div className="flex shrink-0 items-center gap-3">
          <span className={`mt-2 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLE[course.status] ?? ""}`}>
            {course.status}
          </span>
          <AskPanel defaultOpen={Boolean(asks.view)} ai={asks.ai}>
            <AssistantForm
              courseId={courseId}
              chapters={asks.ctx.chapters}
              lessons={asks.ctx.lessons}
              books={asks.ctx.books}
              subject={asks.ctx.subject}
              levels={asks.ctx.levels}
              papers={[]}
              aiReady
              hasResources={asks.hasResources}
              left={1}
              tools={["ask"]}
              returnTo={base}
              compact
            />
            {asks.view && (
              <div className="mt-6 border-t border-line pt-6">
                <DraftEditor key={asks.view.id} courseId={courseId} draft={asks.view} chapters={asks.ctx.chapters} author={asks.author} returnTo={base} />
              </div>
            )}
            {asks.drafts.length > 0 && (
              <div className="mt-6 border-t border-line pt-5">
                <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Recent questions</h3>
                <ul className="space-y-1">
                  {asks.drafts.map((d) => (
                    <li key={d.id}>
                      <Link
                        href={`${base}?ask=${d.id}`}
                        scroll={false}
                        aria-current={d.id === asks.view?.id ? "page" : undefined}
                        className={`block rounded-xl px-3 py-2 text-sm transition-colors duration-[var(--dur-ui)] ${d.id === asks.view?.id ? "bg-brand/10" : "hover:bg-surface"}`}
                      >
                        <span className="line-clamp-2">{d.title}</span>
                        <span className="text-xs text-muted">{when(d.createdAt)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </AskPanel>
        </div>
      </div>

      <ul className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {actions.map((a, i) => (
          <li key={a.href} className="rise-in" style={{ "--i": i } as React.CSSProperties}>
            <Link
              href={a.href}
              className="lift group flex h-full flex-col rounded-2xl border border-line bg-surface px-4 py-3.5 transition-colors hover:border-brand-strong/40"
            >
              <span className="font-semibold">
                {a.label}
                <span aria-hidden className="ml-1 inline-block transition-transform duration-200 ease-out group-hover:translate-x-0.5">→</span>
              </span>
              <span className="mt-0.5 text-xs text-muted">{a.note}</span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={active ? `Students in ${active.name}` : "Your students"} value={shown.length} index={0} />
        <StatCard label="Average progress" value={avgProgress == null ? "—" : `${avgProgress}%`} note={`${lessons} lesson${lessons === 1 ? "" : "s"} in the course`} index={1} />
        <StatCard label="Unanswered doubts" value={waiting} index={2} />
        <StatCard label="To grade" value={toGrade} index={3} />
      </div>

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-semibold">Batches and students</h2>
          <p className="text-sm text-muted">
            Your batches in this course. Admins create batches and move students between them.
          </p>
        </div>
        {batches.length > 1 && (
          <nav aria-label="Filter by batch" className="flex flex-wrap gap-2">
            {[{ id: null as string | null, name: "All batches", students: students.length }, ...batches].map((b) => {
              const on = (active?.id ?? null) === b.id;
              return (
                <Link
                  key={b.id ?? "all"}
                  href={b.id ? `${base}?batch=${b.id}` : base}
                  scroll={false}
                  aria-current={on ? "page" : undefined}
                  className={`rounded-full border px-3 py-1 text-sm font-medium transition-[background-color,border-color,color,transform] duration-200 ease-out active:scale-[0.97] ${
                    on ? "border-brand-strong bg-brand-strong text-brand-ink" : "border-line bg-surface text-muted hover:border-brand-strong/40 hover:text-ink"
                  }`}
                >
                  {b.name} <span className={on ? "opacity-80" : "text-muted"}>· {b.students} student{b.students === 1 ? "" : "s"}</span>
                </Link>
              );
            })}
          </nav>
        )}
      </div>

      {batches.length === 0 ? (
        <EmptyState title="No batch yet" body="When an admin gives you a batch in this course, its students appear here." />
      ) : shown.length === 0 ? (
        <EmptyState title="No students yet" body="Students join your batch automatically when they enrol." />
      ) : (
        <div key={active?.id ?? "all"} className="rise-in overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-line/30 text-left">
              <tr>
                <th className="px-5 py-3 font-semibold">Student</th>
                {batches.length > 1 && !active && <th className="hidden px-5 py-3 font-semibold md:table-cell">Batch</th>}
                <th className="px-5 py-3 font-semibold">Progress</th>
                <th className="hidden px-5 py-3 font-semibold sm:table-cell">Quiz average</th>
                <th className="px-5 py-3 text-center font-semibold">Doubts</th>
                <th className="px-5 py-3 text-center font-semibold">To grade</th>
                <th className="hidden px-5 py-3 font-semibold xl:table-cell">Contact</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((s) => {
                const pct = lessons ? Math.round((100 * s.completed) / lessons) : 0;
                const syllabus = SYLLABUSES.find((x) => x.value === s.syllabus)?.label;
                const about = [s.schoolName, s.grade, syllabus, s.city].filter(Boolean).join(" · ");
                return (
                  <tr key={s.id} className="transition-colors hover:bg-line/20">
                    <td className="px-5 py-3">
                      <p className="font-medium">{s.name}</p>
                      {about && <p className="text-xs text-muted">{about}</p>}
                    </td>
                    {batches.length > 1 && !active && <td className="hidden px-5 py-3 text-muted md:table-cell">{batchName.get(s.batchId)}</td>}
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${s.name}'s progress`}>
                          <div className="h-full origin-left rounded-full bg-brand-strong" style={{ transform: `scaleX(${pct / 100})` }} />
                        </div>
                        <span className="tabular-nums text-xs text-muted">{s.completed} of {lessons} lessons</span>
                      </div>
                    </td>
                    <td className="hidden px-5 py-3 tabular-nums sm:table-cell">
                      {s.quizPercent == null ? <span className="text-muted">—</span> : `${s.quizPercent}%`}
                      {s.quizCount > 0 && <span className="ml-1 text-xs text-muted">over {s.quizCount} quiz{s.quizCount === 1 ? "" : "zes"}</span>}
                    </td>
                    <td className="px-5 py-3 text-center tabular-nums">
                      {s.waitingDoubts ? (
                        <Link href={`/teach/doubts?course=${courseId}`} className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700 hover:underline">
                          {s.waitingDoubts}
                        </Link>
                      ) : (
                        <span className="text-muted">0</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-center tabular-nums">
                      {s.toGrade ? (
                        <Link href={`/teach/grading?course=${courseId}`} className="rounded-full bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand-strong hover:underline">
                          {s.toGrade}
                        </Link>
                      ) : (
                        <span className="text-muted">0</span>
                      )}
                    </td>
                    <td className="hidden whitespace-nowrap px-5 py-3 text-xs text-muted xl:table-cell">
                      {s.email && <p>{s.email}</p>}
                      {phone(s.mobile) && <p>{phone(s.mobile)}</p>}
                      {phone(s.parentMobile) && <p>Parent {phone(s.parentMobile)}</p>}
                      {!s.email && !s.mobile && !s.parentMobile && "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-muted">Contact details are private: only a student&apos;s own teacher and the academy see them.</p>
    </>
  );
}
