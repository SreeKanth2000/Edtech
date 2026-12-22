import "server-only";
import { and, asc, eq, gt } from "drizzle-orm";
import { t, type Db } from "@/db";
import { isR2Configured, setObjectMetadata } from "@/lib/r2";
import { resourceMetadata } from "./metadata";
import { indexKey } from "./search";

/** Pages handled per run: each is one R2 request, and a Worker invocation allows about 1,000. */
export const RETAG_BATCH = 300;

/**
 * Rewrites a resource's R2 metadata after its tags change: the original file
 * (on the first run) and up to RETAG_BATCH page files after `fromPage`.
 * Returns the page to continue from, or null when done.
 */
export async function retagResource(db: Db, resourceId: string, fromPage = 0): Promise<number | null> {
  if (!isR2Configured()) return null;
  const r = await db.select().from(t.courseResources).where(eq(t.courseResources.id, resourceId)).get();
  if (!r) return null;
  if (fromPage === 0 && r.status !== "uploading") await setObjectMetadata(r.storageKey, r.contentType, resourceMetadata(r));
  const P = t.courseResourcePages;
  const pages = await db
    .select({ page: P.page })
    .from(P)
    .where(and(eq(P.resourceId, resourceId), gt(P.page, fromPage)))
    .orderBy(asc(P.page))
    .limit(RETAG_BATCH);
  for (let i = 0; i < pages.length; i += 10) {
    await Promise.all(
      pages.slice(i, i + 10).map((p) => setObjectMetadata(indexKey(r.courseId, r.id, p.page), "text/plain; charset=utf-8", resourceMetadata(r, p.page))),
    );
  }
  return pages.length === RETAG_BATCH ? pages[pages.length - 1].page : null;
}
