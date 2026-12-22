import "server-only";
import { sql } from "drizzle-orm";
import { t, type Db } from "@/db";

/**
 * Makes every edge drop its cached copy of the public pages (home, courses
 * menu, subject pages) by bumping the version the worker puts in its cache
 * keys (cloudflare/worker.ts). Call after any change a visitor could see:
 * course details, status, lessons' free previews, the catalogue.
 */
export async function bumpPublicCache(db: Db) {
  await db
    .insert(t.cacheVersions)
    .values({ name: "public", version: 2 })
    .onConflictDoUpdate({ target: t.cacheVersions.name, set: { version: sql`${t.cacheVersions.version} + 1` } });
}
