/**
 * Bulk-imports a folder of IB Economics / Business Management books into the
 * course Resource Library: works out each book from its file name, creates the
 * two IB courses (with their syllabus units as chapters) if missing, uploads
 * each PDF to R2 under a clear name, reads its text page by page, writes the
 * page files the AI Search index reads, and records everything in D1.
 *
 *   npx tsx --env-file=.env.local scripts/import-resources.mts "<folder>" --env staging [--dry-run] [--only <text>]
 *
 * Any other course: add --course <slug> (the course's web address name, e.g.
 * igcse-economics). Every PDF goes into that course's library, tagged with its
 * programme, board and subject. Past papers, mark schemes and MCQ files are
 * recognised from their names (0455_s23_qp_12.pdf, 0455_s23_ms_12.pdf,
 * 4EC1_01_que_20230601.pdf, "Inflation topic MCQs.pdf") for the question bank:
 * click Update question bank in Admin afterwards.
 *
 * Safe to re-run: each book has a fixed id (from course + file name), so a
 * re-run replaces that book's record and pages instead of duplicating them.
 * The original files are only read, never changed.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { extractText, getDocumentProxy } from "unpdf";
import { cleanPageText } from "../src/lib/resources/chunk.ts";
import { parseBookName, type ParsedBook } from "../src/lib/resources/import-names.ts";
import { PAPER_KIND_LABEL, paperInfo, paperTitle } from "../src/lib/bank/names.ts";
import { resourceMetadata, type TaggedResource } from "../src/lib/resources/metadata.ts";

const args = process.argv.slice(2);
const folder = args.find((a) => !a.startsWith("--") && !["--env", "--only", "--course"].includes(args[args.indexOf(a) - 1]));
const courseSlug = args.includes("--course") ? args[args.indexOf("--course") + 1] : null;
const env = args[args.indexOf("--env") + 1];
const only = args.includes("--only") ? args[args.indexOf("--only") + 1].toLowerCase() : null;
const dryRun = args.includes("--dry-run");
if (!folder || !["staging", "production"].includes(env)) {
  console.error('Usage: tsx --env-file=.env.local scripts/import-resources.mts "<folder>" --env staging|production [--course <slug>] [--dry-run] [--only <text>]');
  process.exit(1);
}
const WRANGLER = path.resolve("node_modules/wrangler/bin/wrangler.js");
const DB_NAME = `high-achivers-${env}`;
const BUCKET = process.env.R2_BUCKET ?? "";
if (!dryRun && BUCKET !== DB_NAME) {
  console.error(`R2_BUCKET is "${BUCKET}" but --env ${env} needs "${DB_NAME}". Set it for this run, e.g. R2_BUCKET=${DB_NAME}.`);
  process.exit(1);
}

// ── The two courses and their units (IB DP Economics 2020 guide, Business Management 2022 guide) ──
const COURSES = {
  economics: {
    id: "0b6c2a10-5e1f-4c3a-9a51-1b0e0c5e0001",
    slug: "ib-economics",
    title: "IB Economics",
    subject: "Economics",
    offeringId: "ib-economics",
    qualificationId: "ib-dp-econ",
    summary: "IB Diploma Economics, SL and HL: micro, macro and the global economy.",
    units: ["Introduction to economics", "Microeconomics", "Macroeconomics", "The global economy"],
  },
  "business-management": {
    id: "0b6c2a10-5e1f-4c3a-9a51-1b0e0c5e0002",
    slug: "ib-business-management",
    title: "IB Business Management",
    subject: "Business Management",
    offeringId: "ib-business-management",
    qualificationId: null,
    summary: "IB Diploma Business Management, SL and HL: people, finance, marketing and operations.",
    units: ["Introduction to business management", "Human resource management", "Finance and accounts", "Marketing", "Operations management"],
  },
} as const;

const q = (v: string | number | null) => (v === null ? "NULL" : typeof v === "number" ? String(v) : `'${v.replace(/'/g, "''")}'`);
const uuidFrom = (s: string) => {
  const h = createHash("sha1").update(s).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

function d1(sqlText: string, label: string) {
  const file = path.join(os.tmpdir(), `ha-import-${process.pid}-${Date.now()}.sql`);
  fs.writeFileSync(file, sqlText);
  const r = spawnSync(process.execPath, [WRANGLER, "d1", "execute", DB_NAME, "--env", env, "--remote", "--file", file, "--json"], {
    encoding: "utf8",
    env: { ...process.env, CI: "true", WRANGLER_HIDE_BANNER: "true" },
    maxBuffer: 64 * 1024 * 1024,
  });
  fs.rmSync(file, { force: true });
  if (r.status !== 0) throw new Error(`D1 ${label} failed:\n${(r.stderr || r.stdout).slice(-2000)}`);
}

function d1Query<T>(sqlText: string): T[] {
  const r = spawnSync(process.execPath, [WRANGLER, "d1", "execute", DB_NAME, "--env", env, "--remote", "--json", "--command", sqlText], {
    encoding: "utf8",
    env: { ...process.env, CI: "true", WRANGLER_HIDE_BANNER: "true" },
  });
  if (r.status !== 0) throw new Error(`D1 query failed:\n${(r.stderr || r.stdout).slice(-2000)}`);
  return JSON.parse(r.stdout)[0].results as T[];
}

const s3 = dryRun
  ? null
  : new S3Client({
      region: "auto",
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY! },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
const put = (key: string, body: string | Uint8Array, type: string, meta?: Record<string, string>) =>
  s3!.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: body, ContentType: type, Metadata: meta }));

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}

// ── Plan ──
const files = fs
  .readdirSync(folder)
  .filter((f) => f.toLowerCase().endsWith(".pdf"))
  .filter((f) => !only || f.toLowerCase().includes(only))
  .sort();
type Item = {
  file: string;
  title: string;
  fileName: string;
  category: string;
  paperKind: string | null;
  courseId: string;
  tags: Omit<TaggedResource, "id" | "courseId" | "scope" | "unit">;
};

/** For --course: a readable title, a tidy stored name and a category from the file name. */
type CourseRow = { id: string; level: string | null; programmeId: string | null; boardId: string | null; subjectId: string | null; label: string | null };
function genericItem(file: string, course: CourseRow): Item {
  const info = paperInfo(file);
  const plain = file.replace(/\.pdf$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  const lower = file.toLowerCase();
  const category = info.kind === "mark_scheme" ? "answers" : info.kind ? "exam_practice"
    : /revision|flashcard|summary/.test(lower) ? "revision"
    : /workbook|worksheet/.test(lower) ? "workbook"
    : /guide/.test(lower) ? "study_guide"
    : /textbook|coursebook|course book|companion/.test(lower) ? "textbook"
    : /answer/.test(lower) ? "answers" : "other";
  return {
    file,
    // Papers: "IGCSE Cambridge Economics (0455) · June 2023 · Paper 1 · Question paper".
    title: info.kind && course.label ? [course.label + (info.code ? ` (${info.code})` : ""), info.session, info.paper, info.level?.toUpperCase(), PAPER_KIND_LABEL[info.kind]].filter(Boolean).join(" · ") : paperTitle(info, plain),
    fileName: file.toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/-+/g, "-").replace(/^-|-(?=\.pdf$)/g, ""),
    category,
    paperKind: info.kind,
    courseId: course.id,
    tags: { programmeId: course.programmeId, boardId: course.boardId, subjectId: course.subjectId, level: info.level ?? course.level },
  };
}

let plan: Item[];
if (courseSlug) {
  const [course] = dryRun && !process.env.R2_BUCKET
    ? [{ id: "(course)", level: null, programmeId: null, boardId: null, subjectId: null, label: "IGCSE Cambridge Economics" }]
    : d1Query<CourseRow>(
        `select c.id, c.level, o.programme_id as programmeId, o.board_id as boardId, o.subject_id as subjectId,
           trim(coalesce(p.name, '') || ' ' || coalesce(b.short_name, '') || ' ' || coalesce(s.name, '')) as label
         from courses c left join offerings o on o.id = c.offering_id
         left join programmes p on p.id = o.programme_id left join boards b on b.id = o.board_id left join subjects s on s.id = o.subject_id
         where c.slug = ${q(courseSlug)}`,
      );
  if (!course) {
    console.error(`No course with the web address name "${courseSlug}" in ${DB_NAME}. Check it in Admin → Courses.`);
    process.exit(1);
  }
  plan = files.map((f) => genericItem(f, course));
} else {
  plan = files.map((f) => {
    const book = parseBookName(f);
    return {
      file: f,
      title: book.title,
      fileName: book.fileName,
      category: book.category,
      paperKind: null,
      courseId: COURSES[book.subject].id,
      tags: { programmeId: "ib", boardId: "ib", subjectId: book.subject, level: book.level ? book.level.toLowerCase() : null },
    };
  });
}
console.log(`${plan.length} PDF${plan.length === 1 ? "" : "s"} → ${DB_NAME}${courseSlug ? ` · course ${courseSlug}` : ""}${dryRun ? " (dry run)" : ""}\n`);
for (const it of plan) console.log(`  ${(it.paperKind ?? it.category).padEnd(14)} ${(it.tags.level ?? "").padEnd(4)}  ${it.title}\n${" ".repeat(22)}← ${it.file}`);
if (dryRun) process.exit(0);

// ── Courses and chapters (created once; existing ones are left as they are) ──
const admin = d1Query<{ id: string }>("select id from profiles where role = 'admin' order by created_at limit 1")[0]?.id ?? null;
let setup = "";
for (const c of courseSlug ? [] : Object.values(COURSES)) {
  setup += `INSERT OR IGNORE INTO courses (id, slug, title, summary, description, subject, offering_id, qualification_id, level, price_paise, status, created_by) VALUES (${[
    c.id, c.slug, c.title, c.summary, "", c.subject, c.offeringId, c.qualificationId,
  ].map(q).join(", ")}, NULL, 0, 'draft', ${q(admin)});\n`;
  c.units.forEach((u, i) => {
    setup += `INSERT OR IGNORE INTO chapters (id, course_id, title, position) VALUES (${q(uuidFrom(`${c.id}:unit:${i + 1}`))}, ${q(c.id)}, ${q(`Unit ${i + 1}: ${u}`)}, ${i + 1});\n`;
  });
}
if (setup) {
  d1(setup, "course setup");
  console.log("\nCourses ready: IB Economics, IB Business Management (drafts, with syllabus units).\n");
}

// ── Books ──
const MAX_STMT = 90_000;
let n = 0;
for (const item of plan) {
  const { file } = item;
  const book = { title: item.title, fileName: item.fileName, category: item.category };
  n++;
  const started = Date.now();
  const course = { id: item.courseId };
  const id = uuidFrom(`${course.id}:${file}`);
  const storageKey = `resources/${course.id}/${id}/${book.fileName}`;
  const bytes = new Uint8Array(fs.readFileSync(path.join(folder, file)));
  process.stdout.write(`[${n}/${plan.length}] ${book.title}\n    ${(bytes.length / 1048576).toFixed(0)} MB · reading`);

  // Text, page by page.
  const pages: { page: number; text: string }[] = [];
  let total = 0;
  try {
    const pdf = await getDocumentProxy(bytes.slice());
    total = pdf.numPages;
    for (let p = 1; p <= total; p++) {
      const { text } = await extractText(pdf, { pages: [p] });
      const clean = cleanPageText(text[0] ?? "");
      if (clean) pages.push({ page: p, text: clean.slice(0, 60_000) });
    }
    await pdf.cleanup().catch(() => {});
  } catch (e) {
    console.log(` · couldn't read: ${(e as Error).message}`);
  }
  process.stdout.write(` ${total} pages (${pages.length} with text) · uploading`);

  // Library tags: the subject's programme, board and subject, and the level when the name says so.
  const tags: TaggedResource = { id, courseId: course.id, scope: "library", ...item.tags, unit: null };
  await put(storageKey, bytes, "application/pdf", resourceMetadata(tags));
  await pool(pages, 24, (p) =>
    put(
      `ai-index/${course.id}/${id}/p${String(p.page).padStart(4, "0")}.txt`,
      `${book.title}\n\n${p.text}`,
      "text/plain; charset=utf-8",
      resourceMetadata(tags, p.page),
    ),
  );

  // Record: replace any earlier import of this book (its pages go with it), then add the pages.
  const ready = pages.length > 0;
  let sqlText = `DELETE FROM course_resources WHERE id = ${q(id)};\n`;
  sqlText += `INSERT INTO course_resources (id, course_id, chapter_id, title, kind, category, scope, programme_id, board_id, subject_id, level, file_name, content_type, size_bytes, storage_key, status, pages_total, pages_done, error, uploaded_by, indexed_at, paper_kind) VALUES (${[
    id, course.id, null, book.title, "pdf", book.category, "library", tags.programmeId, tags.boardId, tags.subjectId, tags.level, book.fileName, "application/pdf", bytes.length, storageKey,
    ready ? "ready" : "no_text", total, total, ready ? null : "No text found. Scanned pages need OCR, which isn't set up.", admin, ready ? Date.now() : null, item.paperKind,
  ].map(q).join(", ")});\n`;
  let batch: string[] = [];
  let size = 0;
  const flush = () => {
    if (batch.length) sqlText += `INSERT INTO course_resource_pages (resource_id, course_id, page, text) VALUES ${batch.join(", ")};\n`;
    batch = [];
    size = 0;
  };
  for (const p of pages) {
    const row = `(${q(id)}, ${q(course.id)}, ${p.page}, ${q(p.text)})`;
    const bytesOf = Buffer.byteLength(row);
    if (size + bytesOf > MAX_STMT) flush();
    batch.push(row);
    size += bytesOf;
  }
  flush();
  d1(sqlText, book.fileName);
  console.log(` · done in ${Math.round((Date.now() - started) / 1000)} s${ready ? "" : " (no text: scanned?)"}`);
}

console.log(`\nImported ${plan.length} file${plan.length === 1 ? "" : "s"}.${plan.some((p) => p.paperKind) ? " Past papers are in: click Update question bank in Admin → Question bank to read their questions." : ""}`);
export type { ParsedBook };
