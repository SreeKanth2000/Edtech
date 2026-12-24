import "server-only";
import { asc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { t } from "@/db";

export type LessonRow = {
  id: string;
  title: string;
  kind: string;
  duration_sec: number | null;
  is_free_preview: boolean;
  position: number;
};
export type ChapterWithLessons = { id: string; title: string; position: number; lessons: LessonRow[] };

/**
 * A course's chapters with their lessons (titles and metadata only, never
 * bodies), both in order. Callers check access to the course first.
 * Replaces the Supabase nested select and the course_syllabus RPC.
 */
export async function chaptersWithLessons(db: Db, courseId: string): Promise<ChapterWithLessons[]> {
  const [chapters, lessons] = await Promise.all([
    db
      .select({ id: t.chapters.id, title: t.chapters.title, position: t.chapters.position })
      .from(t.chapters)
      .where(eq(t.chapters.courseId, courseId))
      .orderBy(asc(t.chapters.position)),
    db
      .select({
        id: t.lessons.id,
        chapter_id: t.lessons.chapterId,
        title: t.lessons.title,
        kind: t.lessons.kind,
        duration_sec: t.lessons.durationSec,
        is_free_preview: t.lessons.isFreePreview,
        position: t.lessons.position,
      })
      .from(t.lessons)
      .where(eq(t.lessons.courseId, courseId))
      .orderBy(asc(t.lessons.position)),
  ]);
  const byChapter = new Map<string, LessonRow[]>();
  for (const { chapter_id, ...l } of lessons) {
    const list = byChapter.get(chapter_id) ?? [];
    list.push(l);
    byChapter.set(chapter_id, list);
  }
  return chapters.map((c) => ({ ...c, lessons: byChapter.get(c.id) ?? [] }));
}

/** The course's teachers' names (public, as on course pages). */
export async function courseTeacherNames(db: Db, courseId: string) {
  const rows = await db
    .select({ name: t.profiles.fullName })
    .from(t.courseTeachers)
    .innerJoin(t.profiles, eq(t.profiles.id, t.courseTeachers.teacherId))
    .where(eq(t.courseTeachers.courseId, courseId));
  return rows.map((r) => r.name).filter(Boolean);
}

/** Ids of the courses this teacher is assigned to (the scope of everything they see). */
export async function teacherCourseIds(db: Db, teacherId: string) {
  const rows = await db.select({ id: t.courseTeachers.courseId }).from(t.courseTeachers).where(eq(t.courseTeachers.teacherId, teacherId));
  return rows.map((r) => r.id);
}

/** The teacher's courses with the fields the dashboards list. */
export async function teacherCourses(db: Db, teacherId: string) {
  const C = t.courses;
  return db
    .select({ id: C.id, title: C.title, status: C.status, qualification_id: C.qualificationId, subject: C.subject, offeringId: C.offeringId, level: C.level, description: C.description })
    .from(t.courseTeachers)
    .innerJoin(C, eq(C.id, t.courseTeachers.courseId))
    .where(eq(t.courseTeachers.teacherId, teacherId))
    .orderBy(asc(C.title));
}
