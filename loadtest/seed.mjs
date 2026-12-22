/**
 * Creates load-test students (loadtest+N@example.com) on staging and enrols
 * them in a course. Needs the always-pass Turnstile test keys on staging.
 *
 *   node loadtest/seed.mjs --staging 200 <course-slug>
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
if (!args.includes("--staging")) throw new Error("Load tests run on staging only: pass --staging");
const [count = "200", course] = args.filter((a) => !a.startsWith("--"));
const BASE = process.env.BASE || "https://high-achivers-staging.highachievers2027.workers.dev";
const PASSWORD = process.env.PASSWORD || "Load-test-2026!";

let made = 0;
for (let i = 0; i < Number(count); i++) {
  const r = await fetch(`${BASE}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE, "x-captcha-response": "XXXX.DUMMY.TOKEN.XXXX" },
    body: JSON.stringify({ email: `loadtest+${i}@example.com`, password: PASSWORD, name: `Load test ${i}` }),
  });
  if (r.ok) made++;
  else if (r.status === 429) i--; // rate limited: wait and retry this one
  await new Promise((ok) => setTimeout(ok, r.status === 429 ? 10_000 : 3_500)); // Better Auth allows ~3 sign-ups per 10 s per IP (unless AUTH_RATE_LIMIT=off)
}
console.log(`${made} new test students (existing ones are kept).`);

if (course) {
  const sql = `insert into enrolments (id, student_id, course_id, source)
select lower(hex(randomblob(16))), u.id, c.id, 'admin' from "user" u, courses c
where u.email like 'loadtest+%@example.com' and c.slug = '${course.replace(/'/g, "''")}'
on conflict do nothing;`;
  mkdirSync(".data", { recursive: true });
  writeFileSync(".data/loadtest-enrol.sql", sql);
  execFileSync("npx", ["wrangler", "d1", "execute", "high-achivers-staging", "--env", "staging", "--remote", "--yes", "--file", ".data/loadtest-enrol.sql"], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
}
