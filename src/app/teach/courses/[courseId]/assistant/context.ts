import "server-only";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { t, type Db } from "@/db";
import { getCatalogue, type Paper } from "@/lib/programmes";
import { visibleInCourse } from "@/lib/resources/visibility";

/**
 * What the assistant needs to know about a course: its name, programme,
 * subject, levels, syllabus papers, chapters and lessons, and the textbooks
 * the AI can use there for this teacher (library books and their own).
 */
export async function courseAiContext(db: Db, courseId: string, teacherId: string | null = null) {
  const R = t.courseResources;
  const [course, chapters, lessons, books, catalogue] = await Promise.all([
    db.select({ title: t.courses.title, offeringId: t.courses.offeringId, level: t.courses.level, subject: t.courses.subject }).from(t.courses).where(eq(t.courses.id, courseId)).get(),
    db.select({ id: t.chapters.id, title: t.chapters.title }).from(t.chapters).where(eq(t.chapters.courseId, courseId)).orderBy(asc(t.chapters.position)),
    db
      .select({ id: t.lessons.id, chapterId: t.lessons.chapterId, title: t.lessons.title })
      .from(t.lessons)
      .where(and(eq(t.lessons.courseId, courseId), isNotNull(t.lessons.chapterId)))
      .orderBy(asc(t.lessons.position)),
    db
      .selectDistinct({ b: R.bookTitle })
      .from(R)
      .where(and(isNotNull(R.bookTitle), eq(R.status, "ready"), visibleInCourse("course_resources", courseId, teacherId ? { id: teacherId, admin: false } : null))),
    getCatalogue(),
  ]);
  if (!course) throw new Error("Course not found");
  const offering = course.offeringId ? catalogue.offerings.find((o) => o.id === course.offeringId) : undefined;
  const programme = offering ? catalogue.programmes.find((p) => p.id === offering.programmeId) : undefined;
  const subject = offering ? catalogue.subjects.find((s) => s.id === offering.subjectId) : undefined;
  const board = offering ? catalogue.boards.find((b) => b.id === offering.boardId) : undefined;
  const ownLevel = offering?.levels.find((l) => l.key === course.level) ?? offering?.levels[0];
  // The course's own level first; the rest let a teacher pitch at e.g. SL or HL.
  const levels = offering && offering.levels.length > 1 ? [ownLevel!, ...offering.levels.filter((l) => l !== ownLevel)].map((l) => l.label) : [];
  const papers: Paper[] = ownLevel?.papers ?? [];
  return {
    courseTitle: course.title,
    programme: programme ? [programme.name, board?.shortName, subject?.name, offering?.code].filter(Boolean).join(" · ") : null,
    levels,
    papers,
    chapters,
    lessons: lessons.map((l) => ({ id: l.id, chapterId: l.chapterId!, title: l.title })),
    /** The course's subject, e.g. "Economics" (each course is one subject). */
    subject: subject?.name ?? course.subject,
    books: books.map((r) => r.b!).sort((a, b) => a.localeCompare(b)),
  };
}
