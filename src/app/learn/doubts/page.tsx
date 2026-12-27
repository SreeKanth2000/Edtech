import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { DoubtThreadCard } from "@/components/doubt-thread";
import { DoubtReplyForm } from "@/components/doubt-reply-form";
import { requireRole } from "@/lib/auth";
import { attachmentsFor } from "@/lib/doubt-attachments";
import { and, asc, desc, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { getDb, t } from "@/db";
import { doubtThreads } from "@/lib/data/doubts";
import { AskDoubtForm } from "./ask-form";
import { markSeen } from "@/lib/data/badges";

export const metadata: Metadata = { title: "Doubts" };

export default async function DoubtsPage({ searchParams }: { searchParams: Promise<{ course?: string; lesson?: string }> }) {
  const { course: initialCourse, lesson: initialLesson } = await searchParams;
  const user = await requireRole("student");
  const db = getDb();
  const teacher = alias(t.profiles, "teacher");
  // Opening Doubts clears the "new answers" badge.
  await markSeen(db, user.id, "doubts");

  // Only their own doubts, and only the courses they're enrolled in right now.
  const [doubts, courseList] = await Promise.all([
    doubtThreads(db, eq(t.doubts.studentId, user.id)),
    db
      .select({ id: t.courses.id, title: t.courses.title, teacherName: teacher.fullName, teacherId: t.batches.teacherId })
      .from(t.enrolments)
      .innerJoin(t.courses, eq(t.courses.id, t.enrolments.courseId))
      // The student's teacher is their batch's teacher.
      .leftJoin(t.batches, eq(t.batches.id, t.enrolments.batchId))
      .leftJoin(teacher, eq(teacher.id, t.batches.teacherId))
      .where(
        and(
          eq(t.enrolments.studentId, user.id),
          or(isNull(t.enrolments.expiresAt), gt(t.enrolments.expiresAt, new Date())),
        ),
      )
      .orderBy(desc(t.enrolments.createdAt)),
  ]);

  // The optional lesson picker lists each course's lessons.
  const lessons = courseList.length
    ? await db
        .select({ id: t.lessons.id, title: t.lessons.title, course_id: t.lessons.courseId, chapter: t.chapters.title })
        .from(t.lessons)
        .innerJoin(t.chapters, eq(t.chapters.id, t.lessons.chapterId))
        .where(inArray(t.lessons.courseId, courseList.map((c) => c.id)))
        .orderBy(asc(t.chapters.position), asc(t.lessons.position))
    : [];
  const courses = courseList.map((c) => ({
    id: c.id,
    title: c.title,
    teacher: c.teacherId ? c.teacherName || "your teacher" : null,
    lessons: lessons.filter((l) => l.course_id === c.id).map((l) => ({ id: l.id, title: l.title, chapter: l.chapter })),
  }));

  const files = await attachmentsFor(db, doubts.map((d) => d.id));
  const waiting = doubts.filter((d) => d.status === "open").length;

  return (
    <>
      <PageHeader
        title="Doubts"
        description={
          doubts.length > 0
            ? `${waiting} waiting for an answer · ${doubts.length} in all`
            : "Ask your teacher anything about your courses."
        }
      />

      <AskDoubtForm courses={courses} initialCourseId={initialCourse} initialLessonId={initialLesson} />

      {doubts.length === 0 ? (
        <EmptyState
          title="No doubts yet"
          body={
            courses.length > 0
              ? "Ask a question above, or under any lesson, and your teacher's answer will appear beside it here."
              : "Once you're enrolled in a course, you can ask your teacher questions here."
          }
        />
      ) : (
        <ul className="space-y-4">
          {doubts.map((d) => (
            <DoubtThreadCard
              key={d.id}
              d={d}
              files={files}
              viewer="student"
              footer={<DoubtReplyForm doubtId={d.id} as="student" status={d.status} />}
            />
          ))}
        </ul>
      )}
    </>
  );
}
