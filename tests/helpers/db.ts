import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as schema from "@/db/schema";
import type { Db } from "@/db";

/** A fresh SQLite database with every migration applied (same files as D1). */
export async function freshDb(): Promise<{ db: Db; close: () => void }> {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ha-db-")), "test.db");
  const client = createClient({ url: `file:${file}` });
  await client.execute("pragma foreign_keys = on");
  const dir = path.resolve("drizzle/migrations");
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    const statements = fs
      .readFileSync(path.join(dir, name), "utf8")
      .split("--> statement-breakpoint")
      .map((s) => s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").trim())
      .filter(Boolean);
    await client.batch(statements, "write");
  }
  return { db: drizzle(client, { schema }) as unknown as Db, close: () => client.close() };
}
