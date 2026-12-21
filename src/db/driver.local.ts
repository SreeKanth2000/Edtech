import "server-only";
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

/**
 * Database for `next dev`: a local SQLite file (.data/local.db) with the same
 * migrations as D1 (npm run db:migrate:local). Chosen by next.config.ts in dev
 * only; Cloudflare builds use driver.d1.ts.
 */
const globalForDb = globalThis as unknown as { __localDb?: Client };
export function getDb() {
  globalForDb.__localDb ??= createClient({ url: `file:${process.env.LOCAL_DB_FILE ?? ".data/local.db"}` });
  return drizzle(globalForDb.__localDb, { schema });
}
