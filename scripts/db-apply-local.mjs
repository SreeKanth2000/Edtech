// Applies every migration in drizzle/migrations to a local SQLite file (default .data/local.db),
// tracking applied files in d1_migrations like wrangler does. Used for local dev and tests.
//   node scripts/db-apply-local.mjs [file]
import { createClient } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";

const file = process.argv[2] ?? ".data/local.db";
fs.mkdirSync(path.dirname(file), { recursive: true });
const db = createClient({ url: `file:${file}` });
await db.execute("pragma foreign_keys = on");
await db.execute("create table if not exists d1_migrations (id integer primary key autoincrement, name text unique, applied_at text default current_timestamp)");
const done = new Set((await db.execute("select name from d1_migrations")).rows.map((r) => r.name));
const dir = "drizzle/migrations";
for (const name of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
  if (done.has(name)) continue;
  const statements = fs
    .readFileSync(path.join(dir, name), "utf8")
    .split("--> statement-breakpoint")
    .map((s) => s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").trim())
    .filter(Boolean);
  await db.batch([...statements, { sql: "insert into d1_migrations (name) values (?)", args: [name] }], "write");
  console.log("applied", name, `(${statements.length} statements)`);
}
db.close();
