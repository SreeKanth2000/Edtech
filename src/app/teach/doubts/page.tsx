import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { DoubtThreadCard } from "@/components/doubt-thread";
import { DoubtReplyForm } from "@/components/doubt-reply-form";
import { requireRole } from "@/lib/auth";
import { attachmentsFor } from "@/lib/doubt-attachments";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, t } from "@/db";
import { doubtThreads, sortForTeacher, type DoubtThread } from "@/lib/data/doubts";

export const metadata: Metadata = { title: "Doubts" };

/** Doubts from the students assigned to this teacher only (canReadDoubt), oldest unanswered first. */
export default async function TeacherDoubts() {
  const user = await requireRole("teacher");
  const db = getDb();

  // Routed to this teacher, in a course they still teach.
  const myCourses = await db.select({ id: t.courseTeachers.courseId }).from(t.courseTeachers).where(eq(t.courseTeachers.teacherId, user.id));
  const courseIds = myCourses.map((c) => c.id);
  const threads =
    courseIds.length === 0 ? [] : sortForTeacher(await doubtThreads(db, and(eq(t.doubts.teacherId, user.id), inArray(t.doubts.courseId, courseIds))!));
  const files = await attachmentsFor(db, threads.map((d) => d.id));

  const waiting = threads.filter((d) => d.status === "open");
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
            : `${waiting.length} waiting · ${answered.length} answered · ${closed.length} closed`
        }
      />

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
          {section("Waiting for you", waiting)}
          {section("Answered", answered, true)}
          {section("Closed", closed, true)}
        </>
      )}
    </>
  );
}
