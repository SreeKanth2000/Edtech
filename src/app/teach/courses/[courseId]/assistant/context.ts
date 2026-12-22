import "server-only";
import { asc, eq } from "drizzle-orm";
import { t, type Db } from "@/db";
import { getCatalogue, type Paper } from "@/lib/programmes";

/** What the assistant needs to know about a course: its name, programme, levels, syllabus papers and chapters. */
export async function courseAiContext(db: Db, courseId: string) {
  const [course, chapters, catalogue] = await Promise.all([
    db.select({ title: t.courses.title, offeringId: t.courses.offeringId, level: t.courses.level }).from(t.courses).where(eq(t.courses.id, courseId)).get(),
    db.select({ id: t.chapters.id, title: t.chapters.title }).from(t.chapters).where(eq(t.chapters.courseId, courseId)).orderBy(asc(t.chapters.position)),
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
  };
}
