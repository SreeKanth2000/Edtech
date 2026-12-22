import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/**
 * Cloudflare D1 rejects LIKE/GLOB patterns longer than 50 characters
 * ("LIKE or GLOB pattern too complex"); local SQLite allows far longer ones,
 * so a long pattern in a CHECK constraint passes every local test and then
 * fails every write on Cloudflare. This guards the final schema.
 */
let db: Db;
let close: () => void;
beforeAll(async () => {
  ({ db, close } = await freshDb());
  await db.insert(t.user).values({ id: "s", name: "s", email: "s@example.com" });
  await db.insert(t.profiles).values({ id: "s", role: "student" });
});
afterAll(() => close());

describe("D1 limits", () => {
  it("no LIKE/GLOB pattern in the schema is longer than 50 characters", async () => {
    const rows = await db.all<{ name: string; sql: string | null }>(sql`select name, sql from sqlite_master where sql is not null`);
    const tooLong = rows.flatMap((r) =>
      [...(r.sql ?? "").matchAll(/\b(?:glob|like)\s+'((?:[^']|'')*)'/gi)].filter((m) => m[1].length > 50).map((m) => `${r.name}: ${m[1]}`),
    );
    expect(tooLong).toEqual([]);
  });

  it("mobile numbers are still checked: +91 and 10 digits starting 6-9", async () => {
    const save = (mobile: string) =>
      db.insert(t.profileDetails).values({ profileId: "s", mobile }).onConflictDoUpdate({ target: t.profileDetails.profileId, set: { mobile } });
    await expect(save("+919876543210")).resolves.toBeDefined();
    for (const bad of ["+915876543210", "+91987654321", "+9198765432100", "+91987654321a", "919876543210x", "+449876543210"]) {
      await expect(save(bad), bad).rejects.toThrow();
    }
  });
});
