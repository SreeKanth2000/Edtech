import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

/**
 * Database on Cloudflare (Workers): the D1 binding "DB".
 * Reads go through the D1 Sessions API so they can be served by a nearby read
 * replica while staying consistent for the visitor (docs/SCALING.md).
 */
export function getDb() {
  const { env } = getCloudflareContext();
  if (!env.DB) throw new Error("No D1 binding \"DB\" in this environment (see wrangler.jsonc)");
  // The worker (cloudflare/worker.ts) opens one session per request, resumed
  // from the visitor's bookmark after a recent write; fall back to a fresh one.
  const session = (env as { DB_SESSION?: ReturnType<D1Database["withSession"]> }).DB_SESSION ?? env.DB.withSession("first-unconstrained");
  const d1 = session as unknown as D1Database;
  return drizzle(d1, { schema });
}
