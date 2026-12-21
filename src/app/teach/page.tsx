import type { Metadata } from "next";
import Link from "@/components/app-link";
import { EmptyState, PageHeader, StatCard } from "@/components/app-shell";
import { DoubtAttachments } from "@/components/doubt-attachments";
import { ProfileNudge } from "@/components/profile-nudge";
import { requireRole } from "@/lib/auth";
import { getMyDetails } from "@/lib/profile-details";
import { attachmentsFor } from "@/lib/doubt-attachments";
import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { getDb, t } from "@/db";
import { teacherCourses } from "@/lib/data/courses";
import { doubtsWithReplies } from "@/lib/data/doubts";

export const metadata: Metadata = { title: "Teacher dashboard" };

type TeacherCourse = { id: string; title: string; status: string; qualification_id: string | null; subject: string };

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-line text-muted",
  review: "bg-accent/20 text-ink",
  published: "bg-success/15 text-success",
  archived: "bg-line text-muted",
};

export default async function TeacherDashboard() {
  const user = await requireRole("teacher");
  const db = getDb();

  // Everything is limited to this teacher's courses.
  const courses: TeacherCourse[] = await teacherCourses(db, user.id);
  const myCourseIds = courses.map((c) => c.id);
  const none = myCourseIds.length === 0;

  const [ungraded, openCount, allOpen, attempts] = none
    ? [[{ n: 0 }], [{ n: 0 }], [], []]
    : await Promise.all([
        db
          .select({ n: count() })
          .from(t.submissions)
          .innerJoin(t.assignments, eq(t.assignments.id, t.submissions.assignmentId))
          .innerJoin(t.lessons, eq(t.lessons.id, t.assignments.lessonId))
          .where(and(isNull(t.submissions.gradedAt), inArray(t.lessons.courseId, myCourseIds))),
        db
          .select({ n: count() })
          .from(t.doubts)
          .where(and(eq(t.doubts.status, "open"), inArray(t.doubts.courseId, myCourseIds))),
        doubtsWithReplies(db, and(eq(t.doubts.status, "open"), inArray(t.doubts.courseId, myCourseIds))!, 5),
        // Test and quiz attempts whose result isn't published yet.
        db
          .select({ id: t.assessmentAttempts.id })
          .from(t.assessmentAttempts)
          .innerJoin(t.assessments, eq(t.assessments.id, t.assessmentAttempts.assessmentId))
          .leftJoin(t.attemptGrades, eq(t.attemptGrades.attemptId, t.assessmentAttempts.id))
          .where(and(inArray(t.assessments.courseId, myCourseIds), isNull(t.attemptGrades.publishedAt))),
      ]);
  const toGrade = ungraded[0]?.n ?? 0;
  const openDoubts = openCount[0]?.n ?? 0;
  const latestDoubts = allOpen;
  const doubtFiles = await attachmentsFor(db, latestDoubts.map((d) => d.id));
  const testsToMark = attempts.length;
  const one = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));


  return (
    <>
      <PageHeader title={`Welcome, ${user.fullName.split(" ")[0]}`} description="Your courses and what needs attention." />
      {!(await getMyDetails(user.id, user.fullName)).complete && <ProfileNudge href="/teach/profile" />}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="My courses" value={courses.length} index={0} />
        <StatCard label="Submissions to grade" index={1} value={(toGrade ?? 0) + testsToMark} note={testsToMark > 0 ? `incl. ${testsToMark} test${testsToMark === 1 ? "" : "s"} to mark` : undefined} />
        <StatCard label="Open doubts" value={openDoubts ?? 0} index={2} />
      </div>

      <div className="mt-10 mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-semibold">Open doubts</h2>
        {(openDoubts ?? 0) > 0 && (
          <Link href="/teach/doubts" className="text-sm font-semibold text-brand-strong hover:underline">
            Reply to doubts →
          </Link>
        )}
      </div>
      {!latestDoubts || latestDoubts.length === 0 ? (
        <EmptyState title="No open doubts" body="When students ask a question, it shows up here." />
      ) : (
        <ul className="space-y-3">
          {latestDoubts.map((d) => {
            const course = one(d.course as { title: string } | { title: string }[] | null);
            const lesson = one(d.lesson as { title: string } | { title: string }[] | null);
            const student = one(d.student as { profile: unknown } | { profile: unknown }[] | null);
            const profile = one(student?.profile as { full_name: string } | { full_name: string }[] | null);
            return (
              <li key={d.id} className="rounded-2xl border border-line bg-surface p-5 space-y-2">
                <p className="text-xs text-muted">
                  {profile?.full_name || "Student"} · {course?.title ?? "Course"}
                  {lesson ? ` › ${lesson.title}` : ""} · {new Date(d.created_at).toLocaleDateString()}
                </p>
                <p className="font-medium whitespace-pre-wrap line-clamp-3">{d.question}</p>
                <DoubtAttachments files={doubtFiles[d.id as string]} />
                <Link href="/teach/doubts" className="inline-block text-xs font-semibold text-brand-strong hover:underline">
                  Reply
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="mt-10 mb-4 text-xl font-semibold">My courses</h2>
      {courses.length === 0 ? (
        <EmptyState
          title="No courses assigned yet"
          body="An admin creates each course and assigns it to you. It will appear here, ready to build."
        />
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {courses.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="min-w-0">
                <Link href={`/teach/courses/${c.id}`} className="block truncate font-semibold hover:text-brand-strong">
                  {c.title}
                </Link>
                <p className="text-sm text-muted">
                  {c.qualification_id ?? c.subject}
                  {" · "}
                  <Link href={`/teach/courses/${c.id}/batches`} className="text-brand-strong hover:underline">Batches</Link>
                  {" · "}
                  <Link href={`/teach/courses/${c.id}/assessments`} className="text-brand-strong hover:underline">Assessments</Link>
                </p>
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLE[c.status]}`}>
                {c.status}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
