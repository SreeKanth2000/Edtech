/**
 * Plans a whole resources folder for upload: reads every file, sorts it into a course, gives it a
 * clear title, and leaves out copies, files already in the Library and anything that isn't teaching
 * material. Writes the plan to a JSON file and prints a summary; nothing is uploaded.
 *
 *   npx tsx --env-file=.env.local scripts/plan-folder-import.mts "E:\Website resources" --env staging --out plan.json
 *
 * Then upload it with:
 *   npx tsx --env-file=.env.local scripts/import-resources.mts --manifest plan.json --env staging
 *
 * The rules for which course and type each file gets are in src/lib/resources/folder-plan.ts.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { FOLDER_COURSES, planFile, type FolderCourse } from "../src/lib/resources/folder-plan.ts";

const args = process.argv.slice(2);
const flag = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const folder = args.find((a, i) => !a.startsWith("--") && !["--env", "--out"].includes(args[i - 1] ?? ""));
const env = flag("--env");
const out = flag("--out");
if (!folder || !env || !out || !["staging", "production"].includes(env)) {
  console.error('Usage: tsx --env-file=.env.local scripts/plan-folder-import.mts "<folder>" --env staging|production --out plan.json');
  process.exit(1);
}
const DB_NAME = `high-achivers-${env}`;
const WRANGLER = path.resolve("node_modules/wrangler/bin/wrangler.js");

function d1Query<T>(sqlText: string): T[] {
  const r = spawnSync(process.execPath, [WRANGLER, "d1", "execute", DB_NAME, "--env", env!, "--remote", "--json", "--command", sqlText], {
    encoding: "utf8",
    env: { ...process.env, CI: "true", WRANGLER_HIDE_BANNER: "true" },
  });
  if (r.status !== 0) throw new Error(`D1 query failed:\n${(r.stderr || r.stdout).slice(-2000)}`);
  return JSON.parse(r.stdout)[0].results as T[];
}

function walk(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, acc);
    else if (e.isFile()) acc.push(p);
  }
  return acc;
}

const sha1 = (file: string) => {
  const h = createHash("sha1");
  const fd = fs.openSync(file, "r");
  const buf = Buffer.alloc(4 * 1024 * 1024);
  let n: number;
  while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  fs.closeSync(fd);
  return h.digest("hex");
};

// What's already on the site: same size and same name stem counts as the same file.
const existing = d1Query<{ size: number; course: string }>("select size_bytes as size, c.slug as course from course_resources r join courses c on c.id = r.course_id");
const existingSizes = new Set(existing.map((e) => e.size));

const all = walk(folder).sort((a, b) => {
  // Prefer the organised copy when the same file sits in two folders.
  const rank = (p: string) => (/Eco Practice Qns|Inthinking/i.test(p) ? 1 : 0);
  return rank(a) - rank(b) || a.localeCompare(b);
});

type Entry = { path: string; rel: string; size: number; course: FolderCourse; title: string; fileName: string; category: string; level: string | null; unit: number | null; sha1: string };
const plan: Entry[] = [];
const skipped: { rel: string; reason: string }[] = [];
const seen = new Map<string, string>();
const stems = new Set(all.filter((p) => /\.pdf$/i.test(p)).map((p) => p.slice(0, -4).toLowerCase()));

let i = 0;
for (const p of all) {
  i++;
  if (i % 200 === 0) process.stderr.write(`  read ${i} of ${all.length}\n`);
  const rel = path.relative(folder, p);
  const r = planFile(rel);
  if (r.skip !== undefined) {
    skipped.push({ rel, reason: r.skip });
    continue;
  }
  if (/\.(docx|pptx)$/i.test(p) && stems.has(p.slice(0, -5).toLowerCase())) {
    skipped.push({ rel, reason: "Word or PowerPoint copy of a PDF in the same folder" });
    continue;
  }
  const size = fs.statSync(p).size;
  if (size === 0) {
    skipped.push({ rel, reason: "Empty file" });
    continue;
  }
  if (existingSizes.has(size) && r.category === "textbook") {
    skipped.push({ rel, reason: "Already in the Library" });
    continue;
  }
  const hash = sha1(p);
  const dup = seen.get(hash);
  if (dup) {
    skipped.push({ rel, reason: `Same file as ${dup}` });
    continue;
  }
  seen.set(hash, rel);
  plan.push({ path: p, rel, size, sha1: hash, ...r });
}

// Two different files can end up with the same title (e.g. two "Sample A" files): number them.
const byKey = new Map<string, Entry[]>();
for (const e of plan) {
  const k = `${e.course}|${e.title.toLowerCase()}`;
  byKey.set(k, [...(byKey.get(k) ?? []), e]);
}
for (const list of byKey.values()) {
  if (list.length < 2) continue;
  list.forEach((e, n) => {
    const folderName = path.basename(path.dirname(e.rel));
    e.title = `${e.title} (${folderName}${list.filter((x) => path.basename(path.dirname(x.rel)) === folderName).length > 1 ? ` ${n + 1}` : ""})`;
  });
}

fs.writeFileSync(out, JSON.stringify({ env, folder, createdAt: new Date().toISOString(), courses: FOLDER_COURSES, files: plan, skipped }, null, 1));

// ── Summary ──
const mb = (n: number) => `${(n / 1048576).toFixed(0)} MB`;
console.log(`\n${plan.length} files to upload (${mb(plan.reduce((s, e) => s + e.size, 0))}), ${skipped.length} left out → ${DB_NAME}\n`);
for (const course of Object.keys(FOLDER_COURSES) as FolderCourse[]) {
  const list = plan.filter((e) => e.course === course);
  if (!list.length) continue;
  const cats = Object.entries(Object.groupBy(list, (e) => e.category)).map(([c, l]) => `${c} ${l!.length}`).join(", ");
  console.log(`${FOLDER_COURSES[course].title}: ${list.length} files, ${mb(list.reduce((s, e) => s + e.size, 0))} (${cats})`);
}
console.log("\nLeft out:");
for (const [reason, list] of Object.entries(Object.groupBy(skipped, (s) => s.reason.startsWith("Same file as") ? "Same file in another folder" : s.reason))) {
  console.log(`  ${String(list!.length).padStart(4)}  ${reason}`);
}
