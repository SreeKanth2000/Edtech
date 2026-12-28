import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { getDb, t } from "@/db";
import { alias } from "drizzle-orm/sqlite-core";
import { getCatalogue } from "@/lib/programmes";
import { courseContext } from "@/lib/course-label";
import { isEnrolled } from "@/lib/permissions";
import { chaptersWithLessons } from "@/lib/data/courses";
import { studentCourseResources } from "@/lib/data/course-resources";
import { CATEGORY, isCategory } from "@/lib/resources/categories";
import { levelLabel } from "@/lib/resources/tag-options";
import { kindLabel } from "@/lib/assessment-kinds";
import { studentAssessments, studentAttemptsWithMarks } from "@/lib/data/assessments";
import { markSeen } from "@/lib/data/badges";

export const metadata: Metadata = { title: "Course" };

type Lesson = {
  id: string;
  title: string;
  kind: string;
  duration_sec: number | null;
  is_free_preview: boolean;
  position: number;
  completed: boolean;
};

type Chapter = {
  id: string;
  title: string;
  position: number;
  lessons: Lesson[];
};

export default async function CoursePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await requireRole("student");
  const db = getDb();
  const C = t.courses;

  const course = await db
    .select({ id: C.id, title: C.title, subject: C.subject, offeringId: C.offeringId, level: C.level, description: C.description })
    .from(C)
    .where(eq(C.slug, slug))
    .get();
  if (!course) notFound();
  // Any status: with free enrolment students can join a course still being prepared.
  // Not enrolled (or expired) → 404, so nothing about the course leaks.
  if (!(await isEnrolled(db, { id: user.id, role: user.role }, course.id))) notFound();
  // Opening the course clears its "new resources" badge on the dashboard.
  await markSeen(db, user.id, `course:${course.id}`);
  const teacher = alias(t.profiles, "teacher");
  const mine = await db
    .select({ batch: t.batches.name, teacher: teacher.fullName })
    .from(t.enrolments)
    .innerJoin(t.batches, eq(t.batches.id, t.enrolments.batchId))
    .leftJoin(teacher, eq(teacher.id, t.batches.teacherId))
    .where(and(eq(t.enrolments.studentId, user.id), eq(t.enrolments.courseId, course.id)))
    .get();

  const [chapters, progress] = await Promise.all([
    chaptersWithLessons(db, course.id),
    db
      .select({ lesson_id: t.lessonProgress.lessonId })
      .from(t.lessonProgress)
      .where(and(eq(t.lessonProgress.studentId, user.id), eq(t.lessonProgress.completed, true))),
  ]);
  const done = new Set(progress.map((p) => p.lesson_id));

  const chapterList: Chapter[] = chapters.map((ch) => ({
    id: ch.id,
    title: ch.title,
    position: ch.position,
    lessons: ch.lessons.map((l) => ({
      ...l,
      completed: done.has(l.id),
    })),
  }));

  const totalLessons = chapterList.reduce((n, ch) => n + ch.lessons.length, 0);
  const completedLessons = chapterList.reduce((n, ch) => n + ch.lessons.filter((l) => l.completed).length, 0);
  const pct = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

  const lessonKindLabel: Record<string, string> = { video: "Video", notes: "Notes", quiz: "Quiz", assignment: "Assignment" };

  // Published assessments for this student (RLS limits them to their batch), plus any already taken.
  const [assessments, attempts, study, resources] = await Promise.all([
    studentAssessments(db, user.id, course.id),
    studentAttemptsWithMarks(db, user.id),
    // Notes and flashcards the course's teachers published (drafts stay hidden), for everyone or this student's batch.
    db
      .select({ id: t.aiDrafts.id, title: t.aiDrafts.title, tool: t.aiDrafts.tool })
      .from(t.aiDrafts)
      .leftJoin(t.enrolments, and(eq(t.enrolments.courseId, t.aiDrafts.courseId), eq(t.enrolments.studentId, user.id)))
      .where(
        and(
          eq(t.aiDrafts.courseId, course.id),
          eq(t.aiDrafts.status, "published"),
          inArray(t.aiDrafts.tool, ["notes", "flashcards"]),
          // Shared with this student's batch (older shares: one batch_id, or the whole course).
          or(
            sql`exists (select 1 from ai_draft_batches x where x.draft_id = ${t.aiDrafts.id} and x.batch_id = ${t.enrolments.batchId})`,
            and(
              sql`not exists (select 1 from ai_draft_batches x where x.draft_id = ${t.aiDrafts.id})`,
              or(isNull(t.aiDrafts.batchId), eq(t.aiDrafts.batchId, t.enrolments.batchId)),
            ),
          ),
        ),
      )
      .orderBy(desc(t.aiDrafts.publishedAt)),
    // Files a teacher or admin shared with this student's batch (and hasn't switched off).
    studentCourseResources(db, user.id, course.id),
  ]);
  const attemptBy = new Map(attempts.map((a) => [a.assessment_id, a]));
  // Shared files sit where the teacher tagged them: under their lesson, else their chapter, else the whole course.
  const lessonIds = new Set(chapterList.flatMap((ch) => ch.lessons.map((l) => l.id)));
  const chapterIds = new Set(chapterList.map((ch) => ch.id));
  const byLesson = new Map<string, StudentResource[]>();
  const byChapter = new Map<string, StudentResource[]>();
  const loose: StudentResource[] = [];
  for (const r of resources) {
    if (r.lessonId && lessonIds.has(r.lessonId)) byLesson.set(r.lessonId, [...(byLesson.get(r.lessonId) ?? []), r]);
    else if (r.chapterId && chapterIds.has(r.chapterId)) byChapter.set(r.chapterId, [...(byChapter.get(r.chapterId) ?? []), r]);
    else loose.push(r);
  }

  return (
    <>
      <PageHeader
        title={course.title}
        morph={`course-${slug}`}
        description={[courseContext(await getCatalogue(), course) || course.subject, mine?.batch, mine?.teacher ? `Teacher: ${mine.teacher}` : null].filter(Boolean).join(" · ")}
      />

      {/* Progress bar */}
      <div className="mb-8 rounded-2xl border border-line bg-surface p-5">
        <div className="mb-2 flex justify-between text-sm">
          <span className="font-medium">{completedLessons} of {totalLessons} lessons complete</span>
          <span className="font-semibold text-brand-strong">{pct}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* Chapter list */}
      <div className="space-y-6">
        {chapterList.map((ch) => (
          <div key={ch.id} className="rounded-2xl border border-line bg-surface">
            <h2 className="border-b border-line px-5 py-4 font-semibold">{ch.title}</h2>
            <ul className="divide-y divide-line">
              {ch.lessons.map((l) => (
                <li key={l.id}>
                  <Link
                    href={`/learn/courses/${slug}/lessons/${l.id}`}
                    className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-line/30"
                  >
                    {/* Completion dot */}
                    <span
                      className={`size-2.5 shrink-0 rounded-full ${l.completed ? "bg-brand" : "border-2 border-line bg-surface"}`}
                      aria-label={l.completed ? "Completed" : "Not completed"}
                    />
                    <span className="flex-1 text-sm font-medium">{l.title}</span>
                    <span className="text-xs text-muted">{lessonKindLabel[l.kind] ?? l.kind}</span>
                    {l.duration_sec && (
                      <span className="text-xs text-muted tabular-nums">
                        {Math.round(l.duration_sec / 60)} min
                      </span>
                    )}
                  </Link>
                  {byLesson.has(l.id) && (
                    <ul aria-label={`Resources for ${l.title}`} className="mb-2 ml-10 mr-3 divide-y divide-line rounded-xl border border-line bg-bg/40">
                      {byLesson.get(l.id)!.map((r, i) => (
                        <ResourceRow key={r.id} r={r} i={i} compact />
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
            {byChapter.has(ch.id) && (
              <div className="border-t border-line">
                <p className="px-5 pt-3 text-xs font-semibold uppercase tracking-wide text-muted">Resources for {ch.title}</p>
                <ul className="divide-y divide-line">
                  {byChapter.get(ch.id)!.map((r, i) => (
                    <ResourceRow key={r.id} r={r} i={i} />
                  ))}
                </ul>
              </div>
            )}
          </div>
        ))}
      </div>

      {assessments && assessments.length > 0 && (
        <div className="mt-6 rounded-2xl border border-line bg-surface">
          <h2 className="border-b border-line px-5 py-4 font-semibold">Assessments</h2>
          <ul className="divide-y divide-line">
            {assessments.map((a) => {
              const t = attemptBy.get(a.id as string);
              const chapter = Array.isArray(a.chapter) ? a.chapter[0] : (a.chapter as { title: string } | null);
              return (
                <li key={a.id}>
                  <Link href={`/learn/courses/${slug}/assessments/${a.id}`} className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-line/30">
                    <span className="flex-1 text-sm font-medium">{a.title}</span>
                    <span className="text-xs text-muted hidden sm:inline">{chapter?.title}</span>
                    <span className="text-xs text-muted">{kindLabel(a.kind)}</span>
                    <span className={`text-xs font-semibold ${t ? "text-brand-strong" : "text-muted"}`}>
                      {t ? resultLabel(t.grade) : "Not taken"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {study.length > 0 && (
        <div className="mt-6 rounded-2xl border border-line bg-surface">
          <h2 className="border-b border-line px-5 py-4 font-semibold">Study notes &amp; flashcards</h2>
          <ul className="divide-y divide-line">
            {study.map((d) => (
              <li key={d.id}>
                <Link href={`/learn/courses/${slug}/study/${d.id}`} className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-line/30">
                  <span className="flex-1 text-sm font-medium">{d.title}</span>
                  <span className="text-xs text-muted">{d.tool === "notes" ? "Notes" : "Flashcards"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {loose.length > 0 && (
        <div className="mt-6 rounded-2xl border border-line bg-surface">
          <h2 className="border-b border-line px-5 py-4 font-semibold">Resources for the whole course</h2>
          <ul className="divide-y divide-line">
            {loose.map((r, i) => (
              <ResourceRow key={r.id} r={r} i={i} />
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

type StudentResource = Awaited<ReturnType<typeof studentCourseResources>>[number];

/** One shared file with View and Download; compact when it sits under a lesson. */
function ResourceRow({ r, i, compact = false }: { r: StudentResource; i: number; compact?: boolean }) {
  return (
    <li className={`rise-in flex flex-wrap items-center gap-3 ${compact ? "px-4 py-2.5" : "px-5 py-3.5"}`} style={{ "--i": Math.min(i, 10) } as React.CSSProperties}>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{r.title}</p>
        <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted">
          {isCategory(r.category) && r.category !== "other" && (
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${CATEGORY[r.category].cls}`}>{CATEGORY[r.category].label}</span>
          )}
          {r.level && <span className="rounded-full bg-ink/5 px-2 py-0.5 text-[11px] font-semibold text-ink">{levelLabel(r.level)}</span>}
          <span>
            {compact ? "" : `${r.chapter || "Whole course"} · `}{FILE_KIND[r.kind] ?? "File"} · {fileSize(r.sizeBytes)}
          </span>
        </p>
      </div>
      <div className="flex gap-1">
        <a
          href={`/api/resources/${r.id}`}
          target="_blank"
          rel="noopener"
          className="rounded-lg bg-brand/10 px-3 py-1.5 text-xs font-semibold text-brand-strong transition-[background-color,scale] duration-[var(--dur-ui)] ease-out hover:bg-brand/20 active:scale-95"
        >
          View
        </a>
        <a
          href={`/api/resources/${r.id}?download=1`}
          className="rounded-lg px-3 py-1.5 text-xs font-semibold text-muted transition-[background-color,color,scale] duration-[var(--dur-ui)] ease-out hover:bg-line hover:text-ink active:scale-95"
        >
          Download
        </a>
      </div>
    </li>
  );
}

const FILE_KIND: Record<string, string> = { pdf: "PDF", docx: "Word", pptx: "PowerPoint", txt: "Text" };
const fileSize = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

type PublishedGrade = { final_score: number; final_max: number; released_at: Date | null };

/** The overall mark as soon as it is marked; the corrected sheet comes later. */
function resultLabel(grade: unknown): string {
  const g = (Array.isArray(grade) ? grade[0] : grade) as PublishedGrade | null | undefined;
  return g ? `${Number(g.final_score)} of ${Number(g.final_max)} marks${g.released_at ? "" : " · corrected sheet not released yet"}` : "Submitted · being marked";
}
