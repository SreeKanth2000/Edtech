import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { DoubtThreadCard } from "@/components/doubt-thread";
import { DoubtReplyForm } from "@/components/doubt-reply-form";
import { requireRole } from "@/lib/auth";
import { attachmentsFor } from "@/lib/doubt-attachments";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, t } from "@/db";
import { doubtThreads, needsAiReview, sortForTeacher, type DoubtThread } from "@/lib/data/doubts";
import { taughtBy } from "@/lib/data/roster";
import Link from "@/components/app-link";

export const metadata: Metadata = { title: "Doubts" };

/** Doubts from the students in this teacher's batches only (canReadDoubt), oldest unanswered first. */
export default async function TeacherDoubts({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  const [user, { course }] = await Promise.all([requireRole("teacher"), searchParams]);
  const db = getDb();

  // Routed to this teacher, in a course they still teach.
  const myCourses = await db.select({ id: t.courseTeachers.courseId }).from(t.courseTeachers).where(eq(t.courseTeachers.teacherId, user.id));
  const allCourseIds = myCourses.map((c) => c.id);
  // ?course= narrows the list to one of the teacher's courses (from its course page).
  const courseIds = course && allCourseIds.includes(course) ? [course] : allCourseIds;
  const filtered = courseIds.length === 1 && allCourseIds.length > 1;
  const threads =
    courseIds.length === 0
      ? []
      : sortForTeacher(
          await doubtThreads(
            db,
            and(eq(t.doubts.teacherId, user.id), inArray(t.doubts.courseId, courseIds), taughtBy(db, user.id, t.doubts.studentId, t.doubts.courseId))!,
          ),
        );
  const files = await attachmentsFor(db, threads.map((d) => d.id));

  // The AI answers first; the teacher checks those, and answers the ones it couldn't.
  const toCheck = threads.filter((d) => d.status === "open" && needsAiReview(d));
  const waiting = threads.filter((d) => d.status === "open" && !needsAiReview(d));
  const answered = threads.filter((d) => d.status === "answered");
  const closed = threads.filter((d) => d.status === "closed");

  const section = (title: string, list: DoubtThread[], muted = false) =>
    list.length > 0 && (
      <section className="mb-10">
        <h2 className={`mb-3 font-semibold ${muted ? "text-muted" : ""}`}>
          {title} ({list.length})
        </h2>
        <ul className="space-y-4">
          {list.map((d) => (
            <DoubtThreadCard
              key={d.id}
              d={d}
              files={files}
              viewer="teacher"
              footer={<DoubtReplyForm doubtId={d.id} as="teacher" status={d.status} />}
            />
          ))}
        </ul>
      </section>
    );

  return (
    <>
      <PageHeader
        title="Doubts"
        description={
          courseIds.length === 0
            ? "Doubts from your students will appear here."
            : `${filtered && threads[0] ? `${threads[0].course?.title ?? "This course"} · ` : ""}${toCheck.length ? `${toCheck.length} AI answers to check · ` : ""}${waiting.length} waiting for you · ${answered.length} answered · ${closed.length} closed`
        }
      />
      {filtered && (
        <p className="-mt-5 mb-6 text-sm">
          <Link href="/teach/doubts" className="font-semibold text-brand-strong hover:underline">Show doubts from all my courses</Link>
        </p>
      )}

      {threads.length === 0 ? (
        <EmptyState
          title={courseIds.length === 0 ? "No courses yet" : "No doubts yet"}
          body={
            courseIds.length === 0
              ? "An admin assigns you to courses. Your students' questions will appear here."
              : "When one of your students asks a question, it shows up here, oldest unanswered first."
          }
        />
      ) : (
        <>
          {section("AI answers to check", toCheck)}
          {section("Waiting for you", waiting)}
          {section("Answered", answered, true)}
          {section("Closed", closed, true)}
        </>
      )}
    </>
  );
}
