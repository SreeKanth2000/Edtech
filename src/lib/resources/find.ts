import "server-only";
import { sql } from "drizzle-orm";
import type { Db } from "@/db";
import { pageLabel } from "./extract";
import { ownFilesInCourse, visibleInCourse, type Viewer } from "./visibility";

/*
 * Plain keyword search over course resources (no AI, no credits): the pages
 * that mention the words, best first, each with a highlighted snippet.
 * Callers check permission; `courseId` null means every course (admin only).
 * With a course: an admin searches every file usable there (visibleInCourse);
 * a teacher only the files they uploaded (ownFilesInCourse), never admin
 * Library files. With no course (admins), every file.
 */

export type ResourceHit = {
  resourceId: string;
  courseId: string;
  courseTitle: string;
  title: string;
  kind: string;
  category: string;
  level: string | null;
  scope: string;
  page: number;
  pageLabel: string;
  /** Text around the match; matched words are wrapped in \u0001 … \u0002. */
  snippet: string;
};

const words = (q: string) => [...new Set(q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].filter((w) => w.length > 1).slice(0, 12);

async function run(db: Db, courseId: string | null, viewer: Viewer, match: string, limit: number) {
  return db.all<Omit<ResourceHit, "pageLabel">>(sql`
    select p.resource_id as resourceId, p.course_id as courseId, c.title as courseTitle, r.title as title, r.kind as kind, r.category as category, r.level as level, r.scope as scope, p.page as page,
      snippet(course_resource_pages_fts, 0, char(1), char(2), '…', 18) as snippet
    from course_resource_pages_fts
    join course_resource_pages p on p.rowid = course_resource_pages_fts.rowid
    join course_resources r on r.id = p.resource_id
    join courses c on c.id = p.course_id
    where course_resource_pages_fts match ${match}
      and r.status = 'ready'
      and r.course_id = p.course_id
      ${courseId ? sql`and ${viewer && !viewer.admin ? ownFilesInCourse("r", courseId, viewer.id) : visibleInCourse("r", courseId, viewer)}` : sql``}
    order by bm25(course_resource_pages_fts)
    limit ${limit}
  `);
}

export async function searchResourcePages(db: Db, courseId: string | null, query: string, viewer: Viewer, limit = 30): Promise<ResourceHit[]> {
  const w = words(query);
  if (!w.length) return [];
  const quoted = w.map((x) => `"${x}"*`);
  // Every word first (most useful); if nothing has them all, any of them.
  let rows = await run(db, courseId, viewer, quoted.join(" AND "), limit);
  if (!rows.length && w.length > 1) rows = await run(db, courseId, viewer, quoted.join(" OR "), limit);
  return rows.map((r) => ({ ...r, pageLabel: pageLabel(r.kind, r.page) }));
}
