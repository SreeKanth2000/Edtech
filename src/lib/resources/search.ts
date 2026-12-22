import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { t } from "@/db";
import { toFtsQuery } from "@/lib/data/library";
import { pageLabel } from "./extract";

/*
 * Search over ONE course's resources. Two sources of hits:
 *   - Cloudflare AI Search (semantic), when the AI_SEARCH binding exists. It
 *     indexes the page files under ai-index/<courseId>/<resourceId>/pNNNN.txt
 *     and is always asked with a folder filter for this course only.
 *   - SQLite FTS5 keyword search over course_resource_pages (always; the
 *     only source in local development and tests).
 * Every hit is then re-read from D1 with course_id = this course, so a stale
 * or mis-filtered index entry from another course can never reach a prompt.
 */

export type Passage = {
  resourceId: string;
  title: string;
  kind: string;
  page: number;
  pageLabel: string;
  text: string;
};

/** The minimal shape of an AI Search instance binding we rely on. */
export type AiSearchInstance = {
  search(req: {
    messages: { role: "user"; content: string }[];
    ai_search_options?: { retrieval?: { max_num_results?: number; filters?: Record<string, unknown> } };
  }): Promise<{ chunks?: { item?: { key?: string }; score?: number }[] }>;
  jobs?: { create(opts?: { description?: string }): Promise<unknown> };
};

export const INDEX_ROOT = "ai-index/";
export const courseIndexFolder = (courseId: string) => `${INDEX_ROOT}${courseId}/`;
export const resourceIndexFolder = (courseId: string, resourceId: string) => `${courseIndexFolder(courseId)}${resourceId}/`;
export const indexKey = (courseId: string, resourceId: string, page: number) =>
  `${resourceIndexFolder(courseId, resourceId)}p${String(page).padStart(4, "0")}.txt`;

/** ai-index/<course>/<resource>/p0003.txt → its parts, or null for anything else. */
export function parseIndexKey(key: string): { courseId: string; resourceId: string; page: number } | null {
  const m = key.match(/^ai-index\/([\w-]+)\/([\w-]+)\/p(\d{1,5})\.txt$/);
  return m ? { courseId: m[1], resourceId: m[2], page: Number(m[3]) } : null;
}

/** "Starts with this course's folder" as an AI Search metadata filter ('0' sorts right after '/'). */
export function courseFolderFilter(courseId: string) {
  const folder = courseIndexFolder(courseId);
  return { folder: { $gte: folder, $lt: `${folder.slice(0, -1)}0` } };
}

export function aiSearchBinding(): AiSearchInstance | null {
  try {
    return ((getCloudflareContext().env as unknown as { AI_SEARCH?: AiSearchInstance }).AI_SEARCH) ?? null;
  } catch {
    return null; // `next dev` / tests: no Workers context
  }
}

type Hit = { resourceId: string; page: number };

async function aiSearchHits(instance: AiSearchInstance, courseId: string, query: string, limit: number): Promise<Hit[]> {
  try {
    const res = await instance.search({
      messages: [{ role: "user", content: query }],
      ai_search_options: { retrieval: { max_num_results: Math.min(limit * 2, 50), filters: courseFolderFilter(courseId) } },
    });
    return (res.chunks ?? []).flatMap((c) => {
      const k = parseIndexKey(c.item?.key ?? "");
      // Belt and braces: drop anything outside this course even if the filter let it through.
      return k && k.courseId === courseId ? [{ resourceId: k.resourceId, page: k.page }] : [];
    });
  } catch (err) {
    console.error("AI Search failed; using keyword search only", err);
    return [];
  }
}

async function keywordHits(db: Db, courseId: string, query: string, limit: number): Promise<Hit[]> {
  const q = toFtsQuery(query);
  if (!q) return [];
  return db.all<Hit>(sql`
    select p.resource_id as resourceId, p.page as page
    from course_resource_pages_fts
    join course_resource_pages p on p.rowid = course_resource_pages_fts.rowid
    where course_resource_pages_fts match ${q} and p.course_id = ${courseId}
    order by bm25(course_resource_pages_fts)
    limit ${limit}
  `);
}

/** Loads hits from D1, ONLY from this course's ready resources, in hit order. */
async function loadPassages(db: Db, courseId: string, hits: Hit[], chapterId: string | null): Promise<Passage[]> {
  if (hits.length === 0) return [];
  const R = t.courseResources;
  const P = t.courseResourcePages;
  const rows = await db
    .select({ resourceId: P.resourceId, page: P.page, text: P.text, title: R.title, kind: R.kind })
    .from(P)
    .innerJoin(R, eq(R.id, P.resourceId))
    .where(
      and(
        eq(P.courseId, courseId),
        eq(R.courseId, courseId),
        eq(R.status, "ready"),
        // A chapter narrows to that chapter's files plus course-wide ones.
        chapterId ? or(eq(R.chapterId, chapterId), isNull(R.chapterId)) : undefined,
        inArray(P.resourceId, [...new Set(hits.map((h) => h.resourceId))]),
      ),
    );
  const byKey = new Map(rows.map((r) => [`${r.resourceId}:${r.page}`, r]));
  const seen = new Set<string>();
  return hits.flatMap((h) => {
    const k = `${h.resourceId}:${h.page}`;
    const r = byKey.get(k);
    if (!r || seen.has(k)) return [];
    seen.add(k);
    return [{ ...r, pageLabel: pageLabel(r.kind, r.page) }];
  });
}

/** When a search finds nothing for a chapter, its files' opening pages (so "a quiz on chapter 3" still has material). */
async function chapterPages(db: Db, courseId: string, chapterId: string, limit: number): Promise<Hit[]> {
  const R = t.courseResources;
  const P = t.courseResourcePages;
  return db
    .select({ resourceId: P.resourceId, page: P.page })
    .from(P)
    .innerJoin(R, eq(R.id, P.resourceId))
    .where(and(eq(P.courseId, courseId), eq(R.chapterId, chapterId), eq(R.status, "ready")))
    .orderBy(R.title, P.page)
    .limit(limit);
}

/**
 * The passages of this course's resources that best match `query`, best
 * first, at most `limit`. Never returns another course's text.
 */
export async function searchCourse(
  db: Db,
  courseId: string,
  query: string,
  opts: { limit?: number; chapterId?: string | null; instance?: AiSearchInstance | null } = {},
): Promise<Passage[]> {
  const limit = Math.min(Math.max(opts.limit ?? 8, 1), 20);
  const chapterId = opts.chapterId ?? null;
  const instance = opts.instance === undefined ? aiSearchBinding() : opts.instance;
  const [semantic, keyword] = await Promise.all([
    instance ? aiSearchHits(instance, courseId, query, limit) : Promise.resolve([]),
    keywordHits(db, courseId, query, limit * 2),
  ]);
  // Interleave the two lists so each contributes its best hits first.
  const merged: Hit[] = [];
  for (let i = 0; i < Math.max(semantic.length, keyword.length); i++) {
    if (semantic[i]) merged.push(semantic[i]);
    if (keyword[i]) merged.push(keyword[i]);
  }
  // Keep the id list small (D1 caps bound parameters per statement).
  let passages = await loadPassages(db, courseId, merged.slice(0, 40), chapterId);
  if (passages.length === 0 && chapterId) passages = await loadPassages(db, courseId, await chapterPages(db, courseId, chapterId, limit), chapterId);
  return passages.slice(0, limit);
}
