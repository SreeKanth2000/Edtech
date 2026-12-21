import "server-only";
import { asc, desc, eq, inArray, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Db } from "@/db";
import { t } from "@/db";

export type DoubtWithReplies = {
  id: string;
  question: string;
  status: string;
  created_at: string;
  course: { id: string; slug: string; title: string };
  lesson: { id: string; title: string } | null;
  student: { profile: { full_name: string } };
  doubt_replies: { id: string; body: string; created_at: string; profiles: { full_name: string }; author: { full_name: string } }[];
};

/**
 * Doubts matching `where`, newest first, with course, lesson, student name and
 * replies (oldest first). Callers build `where` from what the viewer may read:
 * their own doubts, or the courses they teach (lib/permissions canReadDoubt).
 */
export async function doubtsWithReplies(db: Db, where: SQL, limit = 500): Promise<DoubtWithReplies[]> {
  const D = t.doubts;
  const studentProfile = alias(t.profiles, "student_profile");
  const rows = await db
    .select({
      id: D.id,
      question: D.question,
      status: D.status,
      created_at: D.createdAt,
      course: { id: t.courses.id, slug: t.courses.slug, title: t.courses.title },
      lesson_id: t.lessons.id,
      lesson_title: t.lessons.title,
      student_name: studentProfile.fullName,
    })
    .from(D)
    .innerJoin(t.courses, eq(t.courses.id, D.courseId))
    .leftJoin(t.lessons, eq(t.lessons.id, D.lessonId))
    .innerJoin(studentProfile, eq(studentProfile.id, D.studentId))
    .where(where)
    .orderBy(desc(D.createdAt))
    .limit(limit);
  if (rows.length === 0) return [];

  const replies = await db
    .select({ id: t.doubtReplies.id, doubt_id: t.doubtReplies.doubtId, body: t.doubtReplies.body, created_at: t.doubtReplies.createdAt, name: t.profiles.fullName })
    .from(t.doubtReplies)
    .innerJoin(t.profiles, eq(t.profiles.id, t.doubtReplies.authorId))
    .where(inArray(t.doubtReplies.doubtId, rows.map((r) => r.id)))
    .orderBy(asc(t.doubtReplies.createdAt));

  return rows.map((r) => ({
    id: r.id,
    question: r.question,
    status: r.status,
    created_at: r.created_at.toISOString(),
    course: r.course,
    lesson: r.lesson_id ? { id: r.lesson_id, title: r.lesson_title ?? "" } : null,
    student: { profile: { full_name: r.student_name } },
    doubt_replies: replies
      .filter((x) => x.doubt_id === r.id)
      .map((x) => ({ id: x.id, body: x.body, created_at: x.created_at.toISOString(), profiles: { full_name: x.name }, author: { full_name: x.name } })),
  }));
}
