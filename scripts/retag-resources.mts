/**
 * Tags existing Library files from their file names and writes the tags onto
 * their R2 objects (the original and every page file AI Search reads).
 * Safe to run again: it only rewrites metadata.
 *
 *   npx tsx --env-file=.env.local scripts/retag-resources.mts --env staging [--dry-run]
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CopyObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { resourceMetadata, tagsFromFileName, type TaggedResource } from "../src/lib/resources/metadata.ts";

const args = process.argv.slice(2);
const env = args[args.indexOf("--env") + 1];
const dryRun = args.includes("--dry-run");
if (!["staging", "production"].includes(env)) {
  console.error("Usage: tsx --env-file=.env.local scripts/retag-resources.mts --env staging|production [--dry-run]");
  process.exit(1);
}
const WRANGLER = path.resolve("node_modules/wrangler/bin/wrangler.js");
const DB_NAME = `high-achivers-${env}`;
const BUCKET = process.env.R2_BUCKET ?? "";
if (!dryRun && BUCKET !== DB_NAME) {
  console.error(`R2_BUCKET is "${BUCKET}" but --env ${env} needs "${DB_NAME}".`);
  process.exit(1);
}

const run = (extra: string[]) =>
  spawnSync(process.execPath, [WRANGLER, "d1", "execute", DB_NAME, "--env", env, "--remote", ...extra], {
    encoding: "utf8",
    env: { ...process.env, CI: "true", WRANGLER_HIDE_BANNER: "true" },
    maxBuffer: 64 * 1024 * 1024,
  });

/** One read query; returns its rows. */
function d1<T>(sqlText: string): T[] {
  const r = run(["--json", "--command", sqlText.replace(/\s+/g, " ")]);
  if (r.status !== 0) throw new Error(`D1 failed:\n${(r.stderr || r.stdout).slice(-2000)}`);
  return (JSON.parse(r.stdout) as { results: T[] }[])[0].results;
}

/** A batch of writes, sent as a file. */
function d1Write(sqlText: string) {
  const file = path.join(os.tmpdir(), `ha-retag-${process.pid}-${Date.now()}.sql`);
  fs.writeFileSync(file, sqlText);
  const r = run(["--file", file]);
  fs.rmSync(file, { force: true });
  if (r.status !== 0) throw new Error(`D1 write failed:\n${(r.stderr || r.stdout).slice(-2000)}`);
}
const q = (v: string | null) => (v === null ? "NULL" : `'${v.replace(/'/g, "''")}'`);

type Row = TaggedResource & { fileName: string; storageKey: string; contentType: string; status: string; pagesTotal: number | null };
const rows = d1<Row>(`SELECT id, course_id AS courseId, scope, programme_id AS programmeId, board_id AS boardId,
  subject_id AS subjectId, level, unit, file_name AS fileName, storage_key AS storageKey, content_type AS contentType,
  status, pages_total AS pagesTotal FROM course_resources WHERE scope = 'library' ORDER BY file_name`);
const subjects = new Set(d1<{ id: string }>("SELECT id FROM subjects").map((s) => s.id));
const programmes = new Set(d1<{ id: string }>("SELECT id FROM programmes").map((s) => s.id));
const pages = new Map(
  d1<{ id: string; pages: string }>(
    "SELECT resource_id AS id, group_concat(page) AS pages FROM course_resource_pages GROUP BY resource_id",
  ).map((p) => [p.id, p.pages.split(",").map(Number)]),
);

// 1. Tags from the file name, where it carries them.
let updates = "";
for (const r of rows) {
  const t = tagsFromFileName(r.fileName);
  if (!t || !subjects.has(t.subjectId) || !programmes.has(t.programmeId)) {
    console.log(`  untagged name   ${r.fileName} (keeps ${r.subjectId ?? "no subject"})`);
    continue;
  }
  const next = { programmeId: t.programmeId, boardId: t.programmeId === "ib" ? "ib" : r.boardId, subjectId: t.subjectId, level: t.level ?? r.level };
  if (next.programmeId !== r.programmeId || next.boardId !== r.boardId || next.subjectId !== r.subjectId || next.level !== r.level) {
    updates += `UPDATE course_resources SET programme_id = ${q(next.programmeId)}, board_id = ${q(next.boardId)}, subject_id = ${q(next.subjectId)}, level = ${q(next.level)} WHERE id = ${q(r.id)};\n`;
  }
  Object.assign(r, next);
  console.log(`  ${(r.subjectId ?? "").padEnd(20)} ${(r.level ?? "").padEnd(3)} ${r.fileName}`);
}
if (dryRun) {
  console.log(`\nDry run: ${updates.split("\n").filter(Boolean).length} D1 rows would change; R2 untouched.`);
  process.exit(0);
}
if (updates) d1Write(updates);

// 2. R2 metadata on the original and each page file.
const s3 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY! },
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
});
const setMeta = (key: string, type: string, meta: Record<string, string>) =>
  s3.send(
    new CopyObjectCommand({
      Bucket: BUCKET,
      Key: key,
      CopySource: `${BUCKET}/${key.split("/").map(encodeURIComponent).join("/")}`,
      MetadataDirective: "REPLACE",
      ContentType: type,
      Metadata: meta,
    }),
  );
async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<unknown>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}

let objects = 0;
for (const r of rows) {
  if (r.status === "uploading") continue;
  const list = pages.get(r.id) ?? [];
  process.stdout.write(`  ${r.fileName}: ${list.length + 1} objects…`);
  await setMeta(r.storageKey, r.contentType, resourceMetadata(r));
  await pool(list, 24, (p) =>
    setMeta(`ai-index/${r.courseId}/${r.id}/p${String(p).padStart(4, "0")}.txt`, "text/plain; charset=utf-8", resourceMetadata(r, p)),
  );
  objects += list.length + 1;
  console.log(" done");
}
console.log(`\nTagged ${rows.length} library files (${objects} R2 objects).`);
