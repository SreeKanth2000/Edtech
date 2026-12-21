import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

/**
 * Database on Cloudflare (Workers): the D1 binding "DB".
 * Reads go through the D1 Sessions API so they can be served by a nearby read
 * replica while staying consistent within one request (docs/SCALING.md).
 */
export function getDb() {
  const { env } = getCloudflareContext();
  if (!env.DB) throw new Error("No D1 binding \"DB\" in this environment (see wrangler.jsonc)");
  const d1 = env.DB.withSession("first-unconstrained") as unknown as D1Database;
  return drizzle(d1, { schema });
}
