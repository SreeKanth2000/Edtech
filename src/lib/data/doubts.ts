import "server-only";
import { and, asc, desc, eq, inArray, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Db } from "@/db";
import { t } from "@/db";

export type DoubtStatus = "open" | "answered" | "closed";

/** One message after the question: a teacher's reply or the student's follow-up. */
export type ThreadMessage = { id: string; body: string; created_at: string; by: "student" | "teacher"; author: string };

export type DoubtThread = {
  id: string;
  question: string;
  status: DoubtStatus;
  created_at: string;
  /** When the student started waiting for an answer; null once answered or closed. */
  waiting_since: string | null;
  course: { id: string; slug: string; title: string };
  lesson: { id: string; title: string } | null;
  /** The student's batch in the course ("IB Economics HL – Batch 1"); null while they wait for one. */
  batch: string | null;
  student: { id: string; name: string };
  /** The teacher it's routed to; null while the student awaits a teacher. */
  teacher: { id: string; name: string } | null;
  messages: ThreadMessage[];
};

/** Labels for the three states, in the words students and teachers see. */
export const DOUBT_STATUS_LABEL: Record<DoubtStatus, string> = { open: "Waiting", answered: "Answered", closed: "Closed" };

/**
 * Doubts matching `where`, newest first, with course, lesson, student, the
 * routed teacher and the whole thread (oldest first). Callers build `where`
 * from what the viewer may read (lib/permissions canReadDoubt): the
 * student's own doubts, or the doubts routed to a teacher.
 */
export async function doubtThreads(db: Db, where: SQL, limit = 500): Promise<DoubtThread[]> {
  const D = t.doubts;
  const studentProfile = alias(t.profiles, "student_profile");
  const teacherProfile = alias(t.profiles, "teacher_profile");
  const rows = await db
    .select({
      id: D.id,
      question: D.question,
      status: D.status,
      created_at: D.createdAt,
      waiting_since: D.waitingSince,
      course: { id: t.courses.id, slug: t.courses.slug, title: t.courses.title },
      lesson_id: t.lessons.id,
      lesson_title: t.lessons.title,
      student_id: D.studentId,
      student_name: studentProfile.fullName,
      teacher_id: D.teacherId,
      teacher_name: teacherProfile.fullName,
      batch: t.batches.name,
    })
    .from(D)
    .innerJoin(t.courses, eq(t.courses.id, D.courseId))
    .leftJoin(t.lessons, eq(t.lessons.id, D.lessonId))
    .innerJoin(studentProfile, eq(studentProfile.id, D.studentId))
    .leftJoin(teacherProfile, eq(teacherProfile.id, D.teacherId))
    .leftJoin(t.enrolments, and(eq(t.enrolments.studentId, D.studentId), eq(t.enrolments.courseId, D.courseId)))
    .leftJoin(t.batches, eq(t.batches.id, t.enrolments.batchId))
    .where(where)
    .orderBy(desc(D.createdAt))
    .limit(limit);
  if (rows.length === 0) return [];

  const replies = await db
    .select({
      id: t.doubtReplies.id,
      doubt_id: t.doubtReplies.doubtId,
      body: t.doubtReplies.body,
      created_at: t.doubtReplies.createdAt,
      author_id: t.doubtReplies.authorId,
      name: t.profiles.fullName,
    })
    .from(t.doubtReplies)
    .innerJoin(t.profiles, eq(t.profiles.id, t.doubtReplies.authorId))
    .where(inArray(t.doubtReplies.doubtId, rows.map((r) => r.id)))
    .orderBy(asc(t.doubtReplies.createdAt));

  return rows.map((r) => ({
    id: r.id,
    question: r.question,
    status: r.status as DoubtStatus,
    created_at: r.created_at.toISOString(),
    waiting_since: r.waiting_since ? r.waiting_since.toISOString() : null,
    course: r.course,
    lesson: r.lesson_id ? { id: r.lesson_id, title: r.lesson_title ?? "" } : null,
    batch: r.batch ?? null,
    student: { id: r.student_id, name: r.student_name || "Student" },
    teacher: r.teacher_id ? { id: r.teacher_id, name: r.teacher_name || "Your teacher" } : null,
    messages: replies
      .filter((x) => x.doubt_id === r.id)
      .map((x) => ({
        id: x.id,
        body: x.body,
        created_at: x.created_at.toISOString(),
        by: x.author_id === r.student_id ? ("student" as const) : ("teacher" as const),
        author: x.name || (x.author_id === r.student_id ? r.student_name : "Teacher"),
      })),
  }));
}

/** Waiting doubts first (oldest wait first), then answered, then closed (newest activity first). */
export function sortForTeacher(threads: DoubtThread[]) {
  const rank: Record<DoubtStatus, number> = { open: 0, answered: 1, closed: 2 };
  const lastActivity = (d: DoubtThread) => d.messages.at(-1)?.created_at ?? d.created_at;
  return [...threads].sort((a, b) => {
    if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
    if (a.status === "open") return (a.waiting_since ?? a.created_at).localeCompare(b.waiting_since ?? b.created_at);
    return lastActivity(b).localeCompare(lastActivity(a));
  });
}
