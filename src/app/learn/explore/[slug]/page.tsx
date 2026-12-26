import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { ButtonLink } from "@/components/ui";
import { EnrolButton } from "../../enrol/enrol-button";
import { isFreeEnrolment } from "@/lib/enrolment-mode";
import { requireRole } from "@/lib/auth";
import { catalogueEntry } from "@/lib/content/catalogue";
import { eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { chaptersWithLessons, courseTeacherNames } from "@/lib/data/courses";
import { canReadCourse, isEnrolled } from "@/lib/permissions";

export const metadata: Metadata = { title: "Course details" };

type SyllabusLesson = { id: string; title: string; kind: string; duration_sec: number | null; is_free_preview: boolean };
type SyllabusSection = { id: string; title: string; lessons: SyllabusLesson[] };

const KIND: Record<string, string> = { video: "Video", notes: "Notes", quiz: "Quiz", assignment: "Assignment" };

function minutes(sec: number | null) {
  return sec && sec > 0 ? `${Math.max(1, Math.round(sec / 60))} min` : null;
}

/** Details of one published course, for any signed-in student, enrolled or not. */
export default async function CourseDetails({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await requireRole("student");
  const db = getDb();
  const C = t.courses;

  // Published courses, or one this student already joined while it's being prepared (canReadCourse).
  const course = await db
    .select({ id: C.id, slug: C.slug, title: C.title, summary: C.summary, description: C.description, subject: C.subject, qualification_id: C.qualificationId, status: C.status })
    .from(C)
    .where(eq(C.slug, slug))
    .get();
  if (!course || !(await canReadCourse(db, { id: user.id, role: user.role }, course))) notFound();

  const [enrolled, syllabus, teacherNames] = await Promise.all([
    isEnrolled(db, { id: user.id, role: user.role }, course.id),
    // Section and lesson titles only (no lesson content): public for published courses.
    chaptersWithLessons(db, course.id),
    courseTeacherNames(db, course.id),
  ]);
  const enrolment = enrolled ? { id: course.id } : null;

  const q = course.qualification_id ? catalogueEntry(course.qualification_id as string) : undefined;
  const sections: SyllabusSection[] = syllabus.filter((s) => s.lessons.length > 0 || s.title);
  const lessonCount = sections.reduce((n, s) => n + s.lessons.length, 0);
  const previews = sections.reduce((n, s) => n + s.lessons.filter((l) => l.is_free_preview).length, 0);
  const teachers = teacherNames.filter((n) => Boolean(n.trim()));

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href="/learn" className="hover:text-ink">← Dashboard</Link>
      </nav>
      <PageHeader title={course.title as string} morph={`explore-${slug}`} description={q?.name ?? (course.subject as string)} />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          {(course.summary || course.description) && (
            <section className="rounded-2xl border border-line bg-surface p-6 space-y-3">
              <h2 className="font-semibold">About this course</h2>
              {course.summary && <p className="text-sm">{course.summary as string}</p>}
              {course.description && <p className="text-sm whitespace-pre-wrap text-muted">{course.description as string}</p>}
            </section>
          )}

          <section className="rounded-2xl border border-line bg-surface p-6">
            <h2 className="mb-4 font-semibold">What you&apos;ll study</h2>
            {sections.length === 0 ? (
              <p className="text-sm text-muted">The syllabus for this course is being prepared.</p>
            ) : (
              <ol className="space-y-5">
                {sections.map((s, i) => (
                  <li key={s.id}>
                    <p className="font-medium">
                      {i + 1}. {s.title}{" "}
                      <span className="text-xs font-normal text-muted">
                        · {s.lessons.length} lesson{s.lessons.length === 1 ? "" : "s"}
                      </span>
                    </p>
                    {s.lessons.length > 0 && (
                      <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                        {s.lessons.map((l) => (
                          <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                            <span>{l.title}</span>
                            <span className="flex items-center gap-2 text-xs text-muted">
                              {l.is_free_preview && <span className="rounded-full bg-brand/10 px-2 py-0.5 font-semibold text-brand-strong">Free preview</span>}
                              {KIND[l.kind] ?? l.kind}
                              {minutes(l.duration_sec) && <> · {minutes(l.duration_sec)}</>}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <div className="rounded-2xl border border-line bg-surface p-6 space-y-3">
            <dl className="space-y-2 text-sm">
              {q && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Board</dt>
                  <dd className="text-right font-medium">{q.boardName}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Sections</dt>
                <dd className="font-medium">{sections.length}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Lessons</dt>
                <dd className="font-medium">{lessonCount}</dd>
              </div>
              {previews > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Free previews</dt>
                  <dd className="font-medium">{previews}</dd>
                </div>
              )}
              {teachers.length > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Taught by</dt>
                  <dd className="text-right font-medium">{teachers.join(", ")}</dd>
                </div>
              )}
            </dl>
            {enrolment ? (
              <>
                <p className="text-sm font-semibold text-brand-strong">You&apos;re enrolled in this course.</p>
                <ButtonLink href={`/learn/courses/${course.slug}`} className="w-full">Go to course</ButtonLink>
              </>
            ) : isFreeEnrolment() ? (
              <>
                <p className="text-sm text-muted">Enrolment is free for now. You&apos;ll join a batch with a teacher straight away.</p>
                <EnrolButton courseId={course.id} />
              </>
            ) : (
              <p className="text-sm text-muted">Enrolment with payment opens soon. Please check back.</p>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
