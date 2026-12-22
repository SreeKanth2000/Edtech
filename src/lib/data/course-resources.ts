import "server-only";
import { desc, eq } from "drizzle-orm";
import { t, type Db } from "@/db";
import type { ResourceRow } from "@/components/resources/resource-table";

/** Resources for one course, or (admin) every course when courseId is null. Callers check permission first. */
export async function listCourseResources(db: Db, courseId: string | null): Promise<ResourceRow[]> {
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
  const rows = await (courseId ? q.where(eq(R.courseId, courseId)) : q.limit(500));
  return rows.map((r) => ({ ...r, uploader: r.uploader || null }));
}
