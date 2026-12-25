/**
 * Uploads a folder plan made by scripts/plan-folder-import.mts: creates any missing courses (as drafts,
 * linked to their subject page, with syllabus units as chapters), uploads each file to R2, reads its
 * text page by page (PDF pages, Word sections, PowerPoint slides) and records it in the Library.
 *
 *   npx tsx --env-file=.env.local scripts/import-manifest.mts plan.json --env staging [--limit N]
 *
 * Safe to run again: files already recorded are skipped, so an interrupted run carries on.
 * R2_BUCKET must be the bucket of the chosen environment (high-achivers-staging / -production).
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { extractText, getDocumentProxy } from "unpdf";
import { cleanPageText } from "../src/lib/resources/chunk.ts";
import { docxPages, pptxPages, txtPages } from "../src/lib/resources/extract.ts";
import { paperInfo } from "../src/lib/bank/names.ts";
import { resourceMetadata, type TaggedResource } from "../src/lib/resources/metadata.ts";
import type { FolderCourse } from "../src/lib/resources/folder-plan.ts";

const args = process.argv.slice(2);
const flag = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const manifestPath = args.find((a, i) => !a.startsWith("--") && !["--env", "--limit"].includes(args[i - 1] ?? ""));
const env = flag("--env");
const limit = Number(flag("--limit") ?? Infinity);
if (!manifestPath || !env || !["staging", "production"].includes(env)) {
  console.error("Usage: tsx --env-file=.env.local scripts/import-manifest.mts plan.json --env staging|production [--limit N]");
  process.exit(1);
}
const DB_NAME = `high-achivers-${env}`;
const BUCKET = process.env.R2_BUCKET ?? "";
if (BUCKET !== DB_NAME) {
  console.error(`R2_BUCKET is "${BUCKET}" but --env ${env} needs "${DB_NAME}".`);
  process.exit(1);
}
const WRANGLER = path.resolve("node_modules/wrangler/bin/wrangler.js");

type Plan = {
  courses: Record<FolderCourse, { title: string; subject: string; offeringId: string; level: string | null; summary: string }>;
  files: { path: string; rel: string; size: number; sha1: string; course: FolderCourse; title: string; fileName: string; category: string; level: string | null; unit: number | null }[];
};
const plan: Plan = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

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
function d1(sqlText: string, label: string) {
  const file = path.join(os.tmpdir(), `ha-manifest-${process.pid}-${Date.now()}.sql`);
  fs.writeFileSync(file, sqlText);
  for (let attempt = 1; ; attempt++) {
    const r = wrangler(["--file", file]);
    if (r.status === 0) break;
    if (attempt >= 3) {
      fs.rmSync(file, { force: true });
      throw new Error(`D1 ${label} failed:\n${(r.stderr || r.stdout).slice(-2000)}`);
    }
  }
  fs.rmSync(file, { force: true });
}
function d1Query<T>(sqlText: string): T[] {
  const r = wrangler(["--command", sqlText]);
  if (r.status !== 0) throw new Error(`D1 query failed:\n${(r.stderr || r.stdout).slice(-2000)}`);
  return JSON.parse(r.stdout)[0].results as T[];
}

const s3 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY! },
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
});
const put = async (key: string, body: string | Uint8Array, type: string, meta?: Record<string, string>) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: body, ContentType: type, Metadata: meta }));
    } catch (e) {
      if (attempt >= 4) throw e;
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
};
async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}

// ── Courses: find them by web address name, create the missing ones as drafts ──
const admin = d1Query<{ id: string }>("select id from profiles where role = 'admin' order by created_at limit 1")[0]?.id ?? null;
const used = [...new Set(plan.files.map((f) => f.course))];
const QUALIFICATION: Partial<Record<FolderCourse, string>> = { "igcse-economics": "cie-igcse-0455", "a-level-economics": "cie-al-9708" };
let setup = "";
for (const slug of used) {
  const c = plan.courses[slug];
  const id = uuidFrom(`course:${slug}`);
  setup += `INSERT OR IGNORE INTO courses (id, slug, title, summary, description, subject, offering_id, qualification_id, level, price_paise, status, created_by) VALUES (${[
    id, slug, c.title, c.summary, "", c.subject, c.offeringId, QUALIFICATION[slug] ?? null, c.level,
  ].map(q).join(", ")}, 0, 'draft', ${q(admin)});\n`;
}
d1(setup, "courses");
type CourseRow = { id: string; slug: string; programmeId: string | null; boardId: string | null; subjectId: string | null; topics: string | null };
const courses = new Map(
  d1Query<CourseRow>(
    `select c.id, c.slug, o.programme_id as programmeId, o.board_id as boardId, o.subject_id as subjectId, o.topics
     from courses c left join offerings o on o.id = c.offering_id where c.slug in (${used.map(q).join(", ")})`,
  ).map((c) => [c.slug, c]),
);
// Syllabus units as chapters for courses that have none yet.
let chapterSql = "";
const haveChapters = new Set(d1Query<{ courseId: string }>("select distinct course_id as courseId from chapters").map((r) => r.courseId));
for (const c of courses.values()) {
  if (haveChapters.has(c.id) || !c.topics) continue;
  (JSON.parse(c.topics) as string[]).forEach((u, i) => {
    chapterSql += `INSERT OR IGNORE INTO chapters (id, course_id, title, position) VALUES (${q(uuidFrom(`${c.id}:unit:${i + 1}`))}, ${q(c.id)}, ${q(`Unit ${i + 1}: ${u}`)}, ${i + 1});\n`;
  });
}
if (chapterSql) d1(chapterSql, "chapters");
const chapters = d1Query<{ id: string; courseId: string; position: number; title: string }>(
  `select id, course_id as courseId, position, title from chapters where course_id in (${[...courses.values()].map((c) => q(c.id)).join(", ")})`,
);
const chapterFor = (courseId: string, unit: number | null) => (unit ? chapters.find((c) => c.courseId === courseId && c.position === unit) ?? null : null);
console.log(`Courses ready: ${[...courses.values()].map((c) => plan.courses[c.slug as FolderCourse].title).join(", ")}`);

// ── Files ──
const done = new Set(d1Query<{ id: string }>("select id from course_resources").map((r) => r.id));
const todo = plan.files
  .map((f) => ({ ...f, id: uuidFrom(`file:${f.sha1}`) }))
  .filter((f) => !done.has(f.id))
  .slice(0, limit);
console.log(`${plan.files.length - todo.length} already uploaded, ${todo.length} to go\n`);

const TYPE: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain; charset=utf-8",
};
async function readPages(kind: string, bytes: Uint8Array): Promise<{ total: number; pages: { page: number; text: string }[] }> {
  if (kind === "pdf") {
    const pdf = await getDocumentProxy(bytes.slice());
    const pages: { page: number; text: string }[] = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const { text } = await extractText(pdf, { pages: [p] });
      const clean = cleanPageText(text[0] ?? "");
      if (clean) pages.push({ page: p, text: clean.slice(0, 60_000) });
    }
    const total = pdf.numPages;
    await pdf.cleanup().catch(() => {});
    return { total, pages };
  }
  const list = kind === "docx" ? docxPages(bytes) : kind === "pptx" ? pptxPages(bytes) : txtPages(bytes);
  const pages = list.map((text, i) => ({ page: i + 1, text: text.slice(0, 60_000) })).filter((p) => p.text.trim());
  return { total: list.length, pages };
}

const MAX_STMT = 90_000;
const FLUSH_AT = 4 * 1024 * 1024;
let pending = "";
let pendingFiles = 0;
const flush = () => {
  if (!pending) return;
  d1(pending, `${pendingFiles} files`);
  pending = "";
  pendingFiles = 0;
};

let n = 0;
let failed = 0;
let bytesDone = 0;
const started = Date.now();
await pool(todo, 3, async (f) => {
  const course = courses.get(f.course);
  if (!course) throw new Error(`Course ${f.course} missing`);
  const kind = f.fileName.slice(f.fileName.lastIndexOf(".") + 1);
  const chapter = chapterFor(course.id, f.unit);
  const storageKey = `resources/${course.id}/${f.id}/${f.fileName}`;
  try {
    const bytes = new Uint8Array(fs.readFileSync(f.path));
    let total = 0;
    let pages: { page: number; text: string }[] = [];
    let readError: string | null = null;
    try {
      ({ total, pages } = await readPages(kind, bytes));
    } catch (e) {
      readError = (e as Error).message.slice(0, 200);
    }
    const tags: TaggedResource = {
      id: f.id,
      courseId: course.id,
      scope: "library",
      programmeId: course.programmeId,
      boardId: course.boardId,
      subjectId: course.subjectId,
      level: f.level,
      unit: chapter ? chapter.title.replace(/^Unit \d+:\s*/, "") : null,
    };
    await put(storageKey, bytes, TYPE[kind], resourceMetadata(tags));
    await pool(pages, 16, (p) =>
      put(`ai-index/${course.id}/${f.id}/p${String(p.page).padStart(4, "0")}.txt`, `${f.title}\n\n${p.text}`, "text/plain; charset=utf-8", resourceMetadata(tags, p.page)).then(() => {}),
    );
    const ready = pages.length > 0;
    let sqlText = `DELETE FROM course_resources WHERE id = ${q(f.id)};\n`;
    sqlText += `INSERT INTO course_resources (id, course_id, chapter_id, title, kind, category, scope, programme_id, board_id, subject_id, level, unit, file_name, content_type, size_bytes, storage_key, status, pages_total, pages_done, error, uploaded_by, indexed_at, paper_kind) VALUES (${[
      f.id, course.id, chapter?.id ?? null, f.title, kind, f.category, "library", tags.programmeId, tags.boardId, tags.subjectId, tags.level, tags.unit, f.fileName, TYPE[kind], bytes.length, storageKey,
      ready ? "ready" : "no_text", total, total,
      ready ? null : readError ? `Couldn't read this file: ${readError}` : "No text found. Scanned pages need OCR, which isn't set up.",
      admin, ready ? Date.now() : null, paperInfo(f.fileName).kind,
    ].map(q).join(", ")});\n`;
    let batch: string[] = [];
    let size = 0;
    const flushPages = () => {
      if (batch.length) sqlText += `INSERT INTO course_resource_pages (resource_id, course_id, page, text) VALUES ${batch.join(", ")};\n`;
      batch = [];
      size = 0;
    };
    for (const p of pages) {
      const row = `(${q(f.id)}, ${q(course.id)}, ${p.page}, ${q(p.text)})`;
      const b = Buffer.byteLength(row);
      if (size + b > MAX_STMT) flushPages();
      batch.push(row);
      size += b;
    }
    flushPages();
    pending += sqlText;
    pendingFiles++;
    if (pending.length > FLUSH_AT) flush();
    bytesDone += bytes.length;
    n++;
    const mins = (Date.now() - started) / 60000;
    console.log(`[${n}/${todo.length}] ${ready ? "ok     " : "no text"} ${pages.length}/${total} ${kind} · ${f.title}  (${(bytesDone / 1048576).toFixed(0)} MB, ${mins.toFixed(1)} min)`);
  } catch (e) {
    failed++;
    console.log(`[failed] ${f.rel}: ${(e as Error).message.slice(0, 300)}`);
  }
});
flush();
console.log(`\nDone: ${n} uploaded, ${failed} failed, in ${((Date.now() - started) / 60000).toFixed(0)} min. Run it again to retry any that failed.`);
