/**
 * Sorts the Library into each course: tags every file with its chapter,
 * lesson and textbook (src/lib/resources/tagging.ts), using its title, file
 * name and, when given, the folder it was imported from (the import plan).
 * Also adds syllabus units as chapters to the Business courses that have none.
 *
 *   npx tsx scripts/tag-library.mts --env staging [--plan plan.json] [--report unmatched.csv] [--dry-run]
 *
 * Only fills empty tags: a chapter, lesson or book an admin already set is kept.
 * Prints a summary and writes every file it couldn't place to the report.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bookTitleFor, chapterFor, coversWholeCourse, lessonFor, SYLLABUS_UNITS } from "../src/lib/resources/tagging.ts";

const args = process.argv.slice(2);
const flag = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const env = flag("--env");
const dryRun = args.includes("--dry-run");
const planPath = flag("--plan");
const reportPath = flag("--report") ?? path.join(os.tmpdir(), "library-unmatched.csv");
if (env !== "staging" && env !== "production") {
  console.error("Use --env staging or --env production.");
  process.exit(1);
}
const DB_NAME = `high-achivers-${env}`;
const WRANGLER = path.resolve("node_modules/wrangler/bin/wrangler.js");

const q = (v: string | number | null | undefined) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${v.replace(/'/g, "''")}'`);
const uuidFrom = (s: string) => {
  const h = createHash("sha1").update(s).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
function wrangler(extra: string[]) {
  return spawnSync(process.execPath, [WRANGLER, "d1", "execute", DB_NAME, "--env", env!, "--remote", "--json", ...extra], {
    encoding: "utf8",
    env: { ...process.env, CI: "true", WRANGLER_HIDE_BANNER: "true" },
    maxBuffer: 256 * 1024 * 1024,
  });
}
function d1Query<T>(sqlText: string): T[] {
  const r = wrangler(["--command", sqlText]);
  if (r.status !== 0) throw new Error(`D1 query failed:\n${(r.stderr || r.stdout).slice(-2000)}`);
  return JSON.parse(r.stdout)[0].results as T[];
}
function d1File(sqlText: string) {
  const file = path.join(os.tmpdir(), `ha-tag-${process.pid}-${Date.now()}.sql`);
  fs.writeFileSync(file, sqlText);
  const r = wrangler(["--file", file]);
  fs.rmSync(file, { force: true });
  if (r.status !== 0) throw new Error(`D1 update failed:\n${(r.stderr || r.stdout).slice(-2000)}`);
}

// Folder paths from the import plan, by file id (ids are made from each file's hash).
const paths = new Map<string, string>();
if (planPath) {
  const plan = JSON.parse(fs.readFileSync(planPath, "utf8")) as { files: { rel: string; sha1: string }[] };
  for (const f of plan.files) paths.set(uuidFrom(`file:${f.sha1}`), f.rel);
}

type Course = { id: string; slug: string; title: string };
const courses = d1Query<Course>("select id, slug, title from courses");
const bySlug = new Map(courses.map((c) => [c.slug, c]));

// Business courses without chapters get their syllabus units.
const haveChapters = new Set(d1Query<{ courseId: string }>("select distinct course_id as courseId from chapters").map((r) => r.courseId));
const newChapters: string[] = [];
for (const [slug, units] of Object.entries(SYLLABUS_UNITS)) {
  const c = bySlug.get(slug);
  if (!c || haveChapters.has(c.id)) continue;
  units.forEach((title, i) =>
    newChapters.push(`insert into chapters (id, course_id, title, position) values (${q(uuidFrom(`chapter:${c.id}:${i + 1}`))}, ${q(c.id)}, ${q(title)}, ${i + 1});`),
  );
  console.log(`${c.title}: adding ${units.length} syllabus units as chapters`);
}
if (newChapters.length && !dryRun) d1File(newChapters.join("\n"));

const chapters = d1Query<{ id: string; courseId: string; position: number; title: string }>("select id, course_id as courseId, position, title from chapters");
const lessons = d1Query<{ id: string; chapterId: string; title: string }>("select id, chapter_id as chapterId, title from lessons where chapter_id is not null");
type Row = {
  id: string;
  courseId: string;
  title: string;
  fileName: string;
  category: string;
  paperKind: string | null;
  unit: string | null;
  pagesTotal: number | null;
  chapterId: string | null;
  lessonId: string | null;
  bookTitle: string | null;
};
const rows = d1Query<Row>(
  "select id, course_id as courseId, title, file_name as fileName, category, paper_kind as paperKind, unit, pages_total as pagesTotal, chapter_id as chapterId, lesson_id as lessonId, book_title as bookTitle from course_resources where scope = 'library'",
);

const updates: string[] = [];
const unmatched: { course: string; title: string; type: string; why: string }[] = [];
const stats = { files: rows.length, chapter: 0, lesson: 0, book: 0, wholeCourse: 0 };
for (const r of rows) {
  const course = courses.find((c) => c.id === r.courseId)!;
  const own = chapters.filter((c) => c.courseId === r.courseId);
  const file = { title: `${r.title} ${r.fileName}`, unit: r.unit, path: paths.get(r.id) ?? null };
  const set: string[] = [];

  const book = r.bookTitle ?? bookTitleFor(r);
  if (book && !r.bookTitle) set.push(`book_title = ${q(book)}`);
  let chapterId = r.chapterId;
  if (!chapterId && !(r.paperKind || r.category === "textbook" || book)) {
    const ch = chapterFor(course.slug, own, file);
    if (ch) {
      chapterId = ch.id;
      set.push(`chapter_id = ${q(ch.id)}`);
      if (process.env.SHOW) console.log(`  ${course.slug} | ${r.title} → ${ch.title}`);
    }
  }
  if (chapterId && !r.lessonId) {
    const l = lessonFor(lessons.filter((x) => x.chapterId === chapterId), file);
    if (l) {
      set.push(`lesson_id = ${q(l.id)}`);
      stats.lesson++;
    }
  }
  if (book) stats.book++;
  if (chapterId) stats.chapter++;
  const whole = coversWholeCourse({ category: r.category, paperKind: r.paperKind, bookTitle: book });
  if (!chapterId && whole) stats.wholeCourse++;
  if (!chapterId && !whole) {
    unmatched.push({ course: course.title, title: r.title, type: r.category, why: own.length ? "No clear chapter from its name or folder" : "The course has no chapters" });
  }
  if (set.length) updates.push(`update course_resources set ${set.join(", ")} where id = ${q(r.id)};`);
}

console.log(`\n${stats.files} library files`);
console.log(`  ${stats.chapter} with a chapter, ${stats.wholeCourse} cover the whole course (papers, mark schemes, books), ${unmatched.length} unmatched`);
console.log(`  ${stats.book} textbooks or whole guides, ${stats.lesson} with a lesson${lessons.length ? "" : " (no course has lessons yet)"}`);
console.log(`  ${updates.length} files to update${dryRun ? " (dry run: nothing written)" : ""}`);

const csv = (v: string) => `"${v.replace(/"/g, '""')}"`;
fs.writeFileSync(reportPath, ["Course,Title,Type,Why", ...unmatched.map((u) => [u.course, u.title, u.type, u.why].map(csv).join(","))].join("\n"));
console.log(`Unmatched files listed in ${reportPath}`);

if (!dryRun) for (let i = 0; i < updates.length; i += 200) d1File(updates.slice(i, i + 200).join("\n"));
