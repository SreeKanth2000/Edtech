import "server-only";
import { and, desc, eq, gt, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import { visibleInCourse } from "@/lib/resources/visibility";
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
 * Resources usable in one course (visibleInCourse: its own files and the
 * library books whose tags match it), or (admin) every file when courseId is
 * null. Each row says whether the viewer may change it, its tags, and where it's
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
        courseId ? visibleInCourse("course_resources", courseId, { id: viewer.id, admin }) : admin ? undefined : sql`0`,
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
  const shares: { resourceId: string; batchId: string; name: string; enabled: boolean }[] = [];
  for (let i = 0; i < rows.length; i += 80) {
    const ids = rows.slice(i, i + 80).map((r) => r.id);
    shares.push(
      ...(await db
        .select({ resourceId: S.resourceId, batchId: S.batchId, name: B.name, enabled: S.enabled })
        .from(S)
        .innerJoin(B, eq(B.id, S.batchId))
        .where(and(inArray(S.resourceId, ids), courseId ? eq(B.courseId, courseId) : undefined))
        .orderBy(B.name)),
    );
  }
  return rows.map(({ uploadedBy, ...r }) => ({
    ...r,
    uploader: r.uploader || null,
    canEdit: admin || (r.scope === "private" && uploadedBy === viewer.id),
    shares: shares.filter((s) => s.resourceId === r.id).map(({ batchId, name, enabled }) => ({ batchId, name, enabled })),
  }));
}

/** The batches a viewer may share a course's resources with (admins: all; teachers: their own). */
export async function shareableBatches(db: Db, courseId: string, viewer: { id: string; role: string }) {
  const B = t.batches;
  return db
    .select({ id: B.id, name: B.name })
    .from(B)
    .where(viewer.role === "admin" ? eq(B.courseId, courseId) : and(eq(B.courseId, courseId), eq(B.teacherId, viewer.id)))
    .orderBy(B.name);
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
    .selectDistinct({ id: R.id, title: R.title, kind: R.kind, category: R.category, level: R.level, sizeBytes: R.sizeBytes, createdAt: R.createdAt })
    .from(R)
    .innerJoin(S, and(eq(S.resourceId, R.id), eq(S.enabled, true)))
    .innerJoin(E, and(eq(E.batchId, S.batchId), eq(E.studentId, studentId), eq(E.courseId, courseId), or(isNull(E.expiresAt), gt(E.expiresAt, new Date()))))
    // The batch is in this course; the file may come from another course's library (tag match).
    .where(notInArray(R.status, ["uploading", "failed"]))
    .orderBy(R.title);
}
