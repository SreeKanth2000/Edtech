/**
 * The database. `getDb()` returns Drizzle over D1 on Cloudflare and over a local
 * SQLite file in `next dev` (the "@db-driver" alias in next.config.ts / vitest).
 * Use it only from server code, and always through the checks in
 * src/lib/permissions.ts: there is no row-level security underneath.
 */
export { getDb } from "@db-driver";
export * as t from "./schema";
export type Db = ReturnType<typeof import("./driver.d1").getDb>;
