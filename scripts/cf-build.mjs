// Cloudflare build with that environment's PUBLIC build values:
//   node scripts/cf-build.mjs staging   (Workers Builds uses: npm run cf:build:staging)
// Reads cloudflare/<env>.public.env (committed, public values only) into the
// environment, then runs the OpenNext build. Real environment variables win, so a
// value set in the Cloudflare dashboard overrides the file.
import { spawnSync } from "node:child_process";
import fs from "node:fs";

const env = process.argv[2];
if (!env) throw new Error("Usage: node scripts/cf-build.mjs <staging|production>");
const file = `cloudflare/${env}.public.env`;
for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (!m) continue;
  if (!m[1].startsWith("NEXT_PUBLIC_")) throw new Error(`${file}: only NEXT_PUBLIC_ values are allowed (${m[1]})`);
  process.env[m[1]] ??= m[2];
}
const r = spawnSync("npx", ["opennextjs-cloudflare", "build"], { stdio: "inherit", shell: true, env: process.env });
process.exit(r.status ?? 1);
