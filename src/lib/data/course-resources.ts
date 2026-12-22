import "server-only";
import { and, desc, eq, gt, inArray, isNull, notInArray, or } from "drizzle-orm";
import { t, type Db } from "@/db";
import type { ResourceRow } from "@/components/resources/resource-table";
import { getCatalogue } from "@/lib/programmes";

/** Level labels (e.g. SL, HL) a resource can be tagged with, when the course's programme has more than one. */
export async function courseLevelLabels(db: Db, courseId: string): Promise<string[]> {
  const course = await db.select({ offeringId: t.courses.offeringId }).from(t.courses).where(eq(t.courses.id, courseId)).get();
  if (!course?.offeringId) return [];
  const offering = (await getCatalogue()).offerings.find((o) => o.id === course.offeringId);
  return offering && offering.levels.length > 1 ? offering.levels.map((l) => l.label) : [];
}

/**
 * Resources for one course, or (admin) every course when courseId is null,
 * as `viewer` may see them: admins every file, a teacher the course library
 * plus their own private files. Each row says whether the viewer may change
 * it and where it's shared with students. Callers check course access first.
 */
export async function listCourseResources(db: Db, courseId: string | null, viewer: { id: string; role: string }): Promise<ResourceRow[]> {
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
  const mine = admin ? undefined : or(eq(R.scope, "library"), eq(R.uploadedBy, viewer.id));
  const rows = await (courseId ? q.where(and(eq(R.courseId, courseId), mine)) : q.where(mine).limit(500));

  // Sharing, a few ids at a time (D1 caps bound parameters per statement).
  const S = t.courseResourceShares;
  const shares: { resourceId: string; batchId: string; name: string; enabled: boolean }[] = [];
  for (let i = 0; i < rows.length; i += 80) {
    const ids = rows.slice(i, i + 80).map((r) => r.id);
    shares.push(
      ...(await db
        .select({ resourceId: S.resourceId, batchId: S.batchId, name: t.batches.name, enabled: S.enabled })
        .from(S)
        .innerJoin(t.batches, eq(t.batches.id, S.batchId))
        .where(inArray(S.resourceId, ids))
        .orderBy(t.batches.name)),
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
    .where(and(eq(R.courseId, courseId), notInArray(R.status, ["uploading", "failed"])))
    .orderBy(R.title);
}
