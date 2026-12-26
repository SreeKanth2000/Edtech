import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { t } from "@/db";
import { toFtsQuery } from "@/lib/data/library";
import { pageLabel } from "./extract";
import { visibleInCourse, type Viewer } from "./visibility";

/*
 * Search over ONE course's resources. Two sources of hits:
 *   - Cloudflare AI Search (semantic), when the AI_SEARCH binding exists. It
 *     indexes the page files under ai-index/<courseId>/<resourceId>/pNNNN.txt
 *     and is always asked with a folder filter for this course only.
 *   - SQLite FTS5 keyword search over course_resource_pages (always; the
 *     only source in local development and tests).
 * Every hit is then re-read from D1 under visibleInCourse (./visibility.ts):
 * this course's library files and matching tagged library books, plus the
 * asking teacher's own private files. Another course's untagged or
 * non-matching files, and other teachers' private files, never reach a prompt.
 */

export type Passage = {
  resourceId: string;
  title: string;
  kind: string;
  page: number;
  pageLabel: string;
  text: string;
  /** "library" (the course's shared files) or "private" (the asking teacher's own). */
  scope: "library" | "private";
  /** The chapter the file is tagged with, if any (named in citations). */
  chapter?: string | null;
};

const viewerOf = (owner: string | null): Viewer => (owner ? { id: owner, admin: false } : null);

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

/**
 * Semantic hits from the index folders of the courses whose files this
 * course may use (its own, plus the home courses of matching library books).
 * loadPassages re-checks every hit against D1, so a mis-filtered entry is dropped.
 */
async function aiSearchHits(instance: AiSearchInstance, folders: string[], query: string, limit: number): Promise<Hit[]> {
  const lists = await Promise.all(
    folders.slice(0, 6).map(async (folderCourse) => {
      try {
        const res = await instance.search({
          messages: [{ role: "user", content: query }],
          ai_search_options: { retrieval: { max_num_results: Math.min(limit * 2, 50), filters: courseFolderFilter(folderCourse) } },
        });
        return (res.chunks ?? []).flatMap((c) => {
          const k = parseIndexKey(c.item?.key ?? "");
          return k && k.courseId === folderCourse ? [{ resourceId: k.resourceId, page: k.page }] : [];
        });
      } catch (err) {
        console.error("AI Search failed; using keyword search only", err);
        return [];
      }
    }),
  );
  const out: Hit[] = [];
  for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)); i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

/** The courses whose index folders hold files usable in this course. */
async function homeCourses(db: Db, courseId: string, viewer: Viewer): Promise<string[]> {
  const rows = await db.all<{ courseId: string }>(sql`
    select distinct r.course_id as courseId from course_resources r
    where r.status = 'ready' and ${visibleInCourse("r", courseId, viewer)}
  `);
  const ids = rows.map((r) => r.courseId);
  return [courseId, ...ids.filter((id) => id !== courseId)];
}

/** Narrowing by the teacher's picks: one textbook, one lesson. */
type Narrow = { bookTitle?: string | null; lessonId?: string | null };

/** SQL: row `alias` matches the chosen book and lesson (a lesson also keeps the chapter's untagged-lesson files). */
function narrowSql(alias: string, n: Narrow) {
  const r = sql.raw(alias);
  return sql`${n.bookTitle ? sql`and ${r}.book_title = ${n.bookTitle}` : sql``} ${n.lessonId ? sql`and (${r}.lesson_id = ${n.lessonId} or ${r}.lesson_id is null)` : sql``}`;
}

async function keywordHits(db: Db, courseId: string, query: string, limit: number, viewer: Viewer, narrow: Narrow = {}): Promise<Hit[]> {
  const q = toFtsQuery(query);
  if (!q) return [];
  return db.all<Hit>(sql`
    select p.resource_id as resourceId, p.page as page
    from course_resource_pages_fts
    join course_resource_pages p on p.rowid = course_resource_pages_fts.rowid
    join course_resources r on r.id = p.resource_id
    where course_resource_pages_fts match ${q} and r.status = 'ready' and ${visibleInCourse("r", courseId, viewer)} ${narrowSql("r", narrow)}
    order by bm25(course_resource_pages_fts)
    limit ${limit}
  `);
}

type Chapter = { id: string; title: string } | null;

/**
 * A chapter narrows to that chapter's files, plus files for the whole course
 * whose unit tag (if any) appears in the chapter's title.
 */
function chapterFilter(chapter: Chapter) {
  const R = t.courseResources;
  if (!chapter) return undefined;
  return or(eq(R.chapterId, chapter.id), and(isNull(R.chapterId), or(isNull(R.unit), sql`instr(lower(${chapter.title}), lower(${R.unit})) > 0`)));
}

/** Loads hits from D1, ONLY from resources usable in this course by this viewer, in hit order. */
async function loadPassages(db: Db, courseId: string, hits: Hit[], chapter: Chapter, viewer: Viewer, narrow: Narrow = {}): Promise<Passage[]> {
  if (hits.length === 0) return [];
  const R = t.courseResources;
  const P = t.courseResourcePages;
  const rows = await db
    .select({ resourceId: P.resourceId, page: P.page, text: P.text, title: R.title, kind: R.kind, scope: R.scope, chapter: t.chapters.title })
    .from(P)
    .innerJoin(R, eq(R.id, P.resourceId))
    .leftJoin(t.chapters, eq(t.chapters.id, R.chapterId))
    .where(
      and(
        eq(P.courseId, R.courseId),
        eq(R.status, "ready"),
        visibleInCourse("course_resources", courseId, viewer),
        chapterFilter(chapter),
        narrow.bookTitle ? eq(R.bookTitle, narrow.bookTitle) : undefined,
        narrow.lessonId ? or(eq(R.lessonId, narrow.lessonId), isNull(R.lessonId)) : undefined,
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
    return [{ ...r, scope: r.scope === "private" ? ("private" as const) : ("library" as const), pageLabel: pageLabel(r.kind, r.page) }];
  });
}

/** When a search finds nothing for a chapter, its files' opening pages (so "a quiz on chapter 3" still has material). */
async function chapterPages(db: Db, courseId: string, chapter: NonNullable<Chapter>, limit: number, viewer: Viewer, narrow: Narrow = {}): Promise<Hit[]> {
  const R = t.courseResources;
  const P = t.courseResourcePages;
  return db
    .select({ resourceId: P.resourceId, page: P.page })
    .from(P)
    .innerJoin(R, eq(R.id, P.resourceId))
    .where(
      and(
        eq(R.status, "ready"),
        visibleInCourse("course_resources", courseId, viewer),
        eq(R.chapterId, chapter.id),
        narrow.bookTitle ? eq(R.bookTitle, narrow.bookTitle) : undefined,
        narrow.lessonId ? or(eq(R.lessonId, narrow.lessonId), isNull(R.lessonId)) : undefined,
      ),
    )
    .orderBy(R.title, P.page)
    .limit(limit);
}

/**
 * The passages of this course's resources that best match `query`, best
 * first, at most `limit`. Only files usable in this course (visibleInCourse):
 * its own and matching tagged library books, plus `owner`'s private files.
 */
export async function searchCourse(
  db: Db,
  courseId: string,
  query: string,
  opts: {
    limit?: number;
    chapterId?: string | null;
    instance?: AiSearchInstance | null;
    owner?: string | null;
    /** Only this textbook's files. */
    bookTitle?: string | null;
    /** Only files for this lesson (and the chapter's files not tied to a lesson). */
    lessonId?: string | null;
  } = {},
): Promise<Passage[]> {
  const viewer = viewerOf(opts.owner ?? null);
  const narrow: Narrow = { bookTitle: opts.bookTitle ?? null, lessonId: opts.lessonId ?? null };
  const limit = Math.min(Math.max(opts.limit ?? 8, 1), 20);
  const chapter: Chapter = opts.chapterId
    ? ((await db
        .select({ id: t.chapters.id, title: t.chapters.title })
        .from(t.chapters)
        .where(and(eq(t.chapters.id, opts.chapterId), eq(t.chapters.courseId, courseId)))
        .get()) ?? null)
    : null;
  const instance = opts.instance === undefined ? aiSearchBinding() : opts.instance;
  const [semantic, keyword] = await Promise.all([
    instance ? homeCourses(db, courseId, viewer).then((folders) => aiSearchHits(instance, folders, query, limit)) : Promise.resolve([]),
    keywordHits(db, courseId, query, limit * 2, viewer, narrow),
  ]);
  // Interleave the two lists so each contributes its best hits first.
  const merged: Hit[] = [];
  for (let i = 0; i < Math.max(semantic.length, keyword.length); i++) {
    if (semantic[i]) merged.push(semantic[i]);
    if (keyword[i]) merged.push(keyword[i]);
  }
  // Keep the id list small (D1 caps bound parameters per statement).
  let passages = await loadPassages(db, courseId, merged.slice(0, 40), chapter, viewer, narrow);
  if (passages.length === 0 && chapter) {
    passages = await loadPassages(db, courseId, await chapterPages(db, courseId, chapter, limit, viewer, narrow), chapter, viewer, narrow);
  }
  return passages.slice(0, limit);
}
