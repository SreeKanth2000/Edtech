import "server-only";
import { and, desc, eq, gt, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import { ownFilesInCourse, visibleInCourse } from "@/lib/resources/visibility";
import { canShareCourseResource, shareableBatchIds } from "@/lib/permissions";
import type { Role } from "@/db/schema";
import { t, type Db } from "@/db";
import type { ResourceRow } from "@/components/resources/resource-table";
import { getCatalogue } from "@/lib/programmes";

/** The levels (key + label, e.g. sl / SL) a resource can be tagged with, when the course's programme has more than one. */
export async function courseLevels(db: Db, courseId: string): Promise<{ key: string; label: string }[]> {
  const course = await db.select({ offeringId: t.courses.offeringId }).from(t.courses).where(eq(t.courses.id, courseId)).get();
  if (!course?.offeringId) return [];
  const offering = (await getCatalogue()).offerings.find((o) => o.id === course.offeringId);
  return offering && offering.levels.length > 1 ? offering.levels.map((l) => ({ key: l.key, label: l.label })) : [];
}

/** Admin filters for the library view. Empty values mean "any". */
export type ResourceFilters = { subject?: string; programme?: string; level?: string; scope?: string };

/**
 * The resources a viewer manages. Admin: those usable in one course
 * (visibleInCourse: its own files and the library books whose tags match it),
 * or every file when courseId is null. A teacher: only the files they uploaded
 * to that course (they never see admin Library files). Each row says whether the viewer may change it, its tags, and where it's
 * shared with students (in this course's batches, when a course is given).
 * Callers check course access first.
 */
export async function listCourseResources(
  db: Db,
  courseId: string | null,
  viewer: { id: string; role: string },
  filters: ResourceFilters = {},
): Promise<ResourceRow[]> {
  const admin = viewer.role === "admin";
  const R = t.courseResources;
  const q = db
    .select({
      id: R.id,
      courseId: R.courseId,
      courseTitle: t.courses.title,
      chapterId: R.chapterId,
      chapterTitle: t.chapters.title,
      title: R.title,
      kind: R.kind,
      category: R.category,
      level: R.level,
      scope: R.scope,
      programmeId: R.programmeId,
      boardId: R.boardId,
      subjectId: R.subjectId,
      unit: R.unit,
      bookTitle: R.bookTitle,
      lessonId: R.lessonId,
      uploadedBy: R.uploadedBy,
      sizeBytes: R.sizeBytes,
      status: R.status,
      pagesDone: R.pagesDone,
      pagesTotal: R.pagesTotal,
      error: R.error,
      uploader: t.profiles.fullName,
      createdAt: R.createdAt,
    })
    .from(R)
    .innerJoin(t.courses, eq(t.courses.id, R.courseId))
    .leftJoin(t.chapters, eq(t.chapters.id, R.chapterId))
    .leftJoin(t.profiles, eq(t.profiles.id, R.uploadedBy))
    .orderBy(desc(R.createdAt))
    .$dynamic();
  const rows = await q
    .where(
      and(
        courseId
          ? admin
            ? visibleInCourse("course_resources", courseId, { id: viewer.id, admin })
            : ownFilesInCourse("course_resources", courseId, viewer.id)
          : admin
            ? undefined
            : sql`0`,
        filters.subject ? eq(R.subjectId, filters.subject) : undefined,
        filters.programme ? eq(R.programmeId, filters.programme) : undefined,
        filters.level ? eq(R.level, filters.level) : undefined,
        filters.scope === "library" || filters.scope === "private" ? eq(R.scope, filters.scope) : undefined,
      ),
    )
    .limit(courseId ? 1000 : 500);

  // Sharing, a few ids at a time (D1 caps bound parameters per statement).
  const S = t.courseResourceShares;
  const B = t.batches;
  const shares: { resourceId: string; batchId: string; name: string; enabled: boolean; teacherId: string | null }[] = [];
  for (let i = 0; i < rows.length; i += 80) {
    const ids = rows.slice(i, i + 80).map((r) => r.id);
    shares.push(
      ...(await db
        .select({ resourceId: S.resourceId, batchId: S.batchId, name: B.name, enabled: S.enabled, teacherId: B.teacherId })
        .from(S)
        .innerJoin(B, eq(B.id, S.batchId))
        .where(inArray(S.resourceId, ids))
        .orderBy(B.name)),
    );
  }
  return rows.map(({ uploadedBy, ...r }) => ({
    ...r,
    uploader: r.uploader || null,
    canEdit: admin || (r.scope === "private" && uploadedBy === viewer.id),
    // Every batch it's shared with, in any course (batch names carry the course); "mine" ones this viewer controls.
    shares: shares
      .filter((s) => s.resourceId === r.id)
      .map(({ batchId, name, enabled, teacherId }) => ({ batchId, name, enabled, mine: admin || teacherId === viewer.id })),
  }));
}

/** What the admin tag editor offers beyond the catalogue: every course's chapters and lessons, and the book titles in use. */
export async function courseTagExtras(db: Db) {
  const [chapters, lessons, books] = await Promise.all([
    db.select({ id: t.chapters.id, courseId: t.chapters.courseId, title: t.chapters.title }).from(t.chapters).orderBy(t.chapters.position),
    db.select({ id: t.lessons.id, chapterId: t.lessons.chapterId, title: t.lessons.title }).from(t.lessons).orderBy(t.lessons.position),
    db.selectDistinct({ b: t.courseResources.bookTitle }).from(t.courseResources).where(sql`${t.courseResources.bookTitle} is not null`),
  ]);
  return {
    chapters,
    lessons: lessons.flatMap((l) => (l.chapterId ? [{ id: l.id, chapterId: l.chapterId, title: l.title }] : [])),
    books: books.map((r) => r.b!).sort((a, b) => a.localeCompare(b)),
  };
}

/** The batches a viewer may share a course's resources with (admins: all; teachers: their own). */
export async function shareableBatches(db: Db, courseId: string, viewer: { id: string; role: string }) {
  const B = t.batches;
  return db
    .select({ id: B.id, name: B.name })
    .from(B)
    .where(viewer.role === "admin" ? eq(B.courseId, courseId) : and(eq(B.courseId, courseId), eq(B.teacherId, viewer.id)))
    .orderBy(B.number);
}

export type ShareTarget = {
  courseId: string;
  course: string;
  batches: { id: string; name: string; shared: boolean; enabled: boolean }[];
};

/**
 * Where a viewer may share a resource: each course it belongs to (its own, or
 * one its library tags reach) that the viewer teaches (admins: every course),
 * with the viewer's batches there. The course being worked in comes first.
 */
export async function shareTargets(db: Db, viewer: { id: string; role: string }, resourceId: string, firstCourseId?: string): Promise<ShareTarget[]> {
  const actor = { id: viewer.id, role: viewer.role as Role };
  const candidates =
    viewer.role === "admin"
      ? await db.select({ id: t.courses.id, title: t.courses.title }).from(t.courses)
      : await db
          .select({ id: t.courses.id, title: t.courses.title })
          .from(t.courseTeachers)
          .innerJoin(t.courses, eq(t.courses.id, t.courseTeachers.courseId))
          .where(eq(t.courseTeachers.teacherId, viewer.id));
  const shared = new Map(
    (
      await db
        .select({ batchId: t.courseResourceShares.batchId, enabled: t.courseResourceShares.enabled })
        .from(t.courseResourceShares)
        .where(eq(t.courseResourceShares.resourceId, resourceId))
    ).map((r) => [r.batchId, r.enabled]),
  );
  const out: ShareTarget[] = [];
  for (const c of candidates) {
    if (!(await canShareCourseResource(db, actor, resourceId, c.id))) continue;
    const ids = await shareableBatchIds(db, actor, c.id);
    if (ids.length === 0) continue;
    const batches = await db
      .select({ id: t.batches.id, name: t.batches.name })
      .from(t.batches)
      .where(inArray(t.batches.id, ids))
      .orderBy(t.batches.number);
    out.push({
      courseId: c.id,
      course: c.title,
      batches: batches.map((b) => ({ ...b, shared: shared.has(b.id), enabled: shared.get(b.id) ?? false })),
    });
  }
  return out.sort((a, b) => Number(b.courseId === firstCourseId) - Number(a.courseId === firstCourseId) || a.course.localeCompare(b.course));
}

/**
 * The resources a student sees in a course: shared with their batch and
 * switched on (the same rule as canStudentOpenResource).
 */
export async function studentCourseResources(db: Db, studentId: string, courseId: string) {
  const R = t.courseResources;
  const S = t.courseResourceShares;
  const E = t.enrolments;
  return db
    .selectDistinct({
      id: R.id,
      title: R.title,
      kind: R.kind,
      category: R.category,
      level: R.level,
      sizeBytes: R.sizeBytes,
      createdAt: R.createdAt,
      // Its chapter here when it's this course's own file; otherwise the library's unit tag.
      chapter: sql<string | null>`case when ${R.courseId} = ${courseId} then ${t.chapters.title} else ${R.unit} end`,
      // Where it sits on the course page: its own chapter and lesson tags (other courses' files sit under "Whole course").
      chapterId: sql<string | null>`case when ${R.courseId} = ${courseId} then ${R.chapterId} end`,
      lessonId: sql<string | null>`case when ${R.courseId} = ${courseId} then ${R.lessonId} end`,
    })
    .from(R)
    .leftJoin(t.chapters, eq(t.chapters.id, R.chapterId))
    .innerJoin(S, and(eq(S.resourceId, R.id), eq(S.enabled, true)))
    .innerJoin(E, and(eq(E.batchId, S.batchId), eq(E.studentId, studentId), eq(E.courseId, courseId), or(isNull(E.expiresAt), gt(E.expiresAt, new Date()))))
    // The batch is in this course; the file may come from another course's library (tag match).
    .where(notInArray(R.status, ["uploading", "failed"]))
    .orderBy(R.title);
}
