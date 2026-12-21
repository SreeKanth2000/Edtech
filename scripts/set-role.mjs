/**
 * Gives an existing account a role: the way to make the first admin.
 *
 *   npm run db:set-role -- you@example.com admin              local database
 *   npm run db:set-role -- you@example.com admin --staging    staging D1
 *   npm run db:set-role -- you@example.com teacher --production
 *
 * The account must have signed up first. Teachers also get their teachers row.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@libsql/client";

const args = process.argv.slice(2);
const [email, role] = args.filter((a) => !a.startsWith("--"));
const target = args.includes("--production") ? "production" : args.includes("--staging") ? "staging" : "local";
if (!email || !["student", "teacher", "admin"].includes(role)) {
  console.error("Usage: npm run db:set-role -- <email> <student|teacher|admin> [--staging|--production]");
  process.exit(1);
}

const q = (v) => `'${String(v).replace(/'/g, "''")}'`;
const who = `(select id from "user" where lower(email) = lower(${q(email)}))`;
const sql = [
  `update profiles set role = ${q(role)}, updated_at = cast(unixepoch('subsec') * 1000 as integer) where id = ${who};`,
  role === "teacher" ? `insert into teachers (profile_id) select ${who} where ${who} is not null on conflict do nothing;` : "",
  `select p.id, p.role from profiles p where p.id = ${who};`,
].filter(Boolean).join("\n");

if (target === "local") {
  const db = createClient({ url: `file:${process.env.LOCAL_DB_FILE ?? ".data/local.db"}` });
  const rs = await db.batch(sql.split("\n"), "write");
  const row = rs.at(-1).rows[0];
  console.log(row ? `${email} is now ${row.role}.` : `No account with email ${email}. Sign up first.`);
} else {
  const name = { staging: "high-achivers-staging", production: "high-achivers-production" }[target];
  mkdirSync(".data", { recursive: true });
  writeFileSync(".data/set-role.sql", sql + "\n");
  execFileSync("npx", ["wrangler", "d1", "execute", name, "--env", target, "--remote", "--yes", "--file", ".data/set-role.sql"], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
}
