import "server-only";
import { and, eq, gt, lt } from "drizzle-orm";
import { getDb, t } from "@/db";

/*
 * The AI result cache: the same request (same model, instructions, prompt and
 * output limit) is answered from here instead of being paid for again. Results
 * are kept 30 days. Any cache problem is ignored: the request just goes to Claude.
 */

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export async function aiCacheKey(parts: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(parts));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function aiCacheGet<T>(key: string, now = new Date()): Promise<T | null> {
  try {
    const db = getDb();
    const row = await db
      .select({ value: t.aiCache.value })
      .from(t.aiCache)
      .where(and(eq(t.aiCache.key, key), gt(t.aiCache.createdAt, new Date(now.getTime() - KEEP_MS))))
      .get();
    return row ? (JSON.parse(row.value) as T) : null;
  } catch {
    return null;
  }
}

export async function aiCachePut(key: string, model: string, value: unknown, now = new Date()): Promise<void> {
  try {
    const db = getDb();
    const row = { model, value: JSON.stringify(value), createdAt: now };
    await db.insert(t.aiCache).values({ key, ...row }).onConflictDoUpdate({ target: t.aiCache.key, set: row });
    await db.delete(t.aiCache).where(lt(t.aiCache.createdAt, new Date(now.getTime() - KEEP_MS)));
  } catch (err) {
    console.error("AI cache write failed", err);
  }
}
