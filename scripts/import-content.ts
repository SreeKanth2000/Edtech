/**
 * Loads the reviewed files in content/ into the database (docs/requirements.pdf,
 * deployment step 12). Safe to run again: rows are upserted by their ids.
 *
 *   npm run content:check            validate only, no database needed
 *   npm run content:import           syllabus + approved questions and diagrams
 *   npm run content:import -- --drafts   also load drafts (test databases only)
 *
 *   npm run content:import -- --staging      write to the staging D1 database
 *   npm run content:import -- --production   write to the production D1 database
 *
 * Writes an upsert SQL file (.data/content-import.sql), then applies it: to
 * the local SQLite file by default, or to D1 with `wrangler d1 execute --remote`
 * (needs `npx wrangler login`). Runs on your computer or in CI, never in the app.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@libsql/client";
import { getTableConfig, type SQLiteTable } from "drizzle-orm/sqlite-core";
import * as schema from "../src/db/schema";
import { ids, loadContent } from "../src/lib/content/load";
import { reviewStateOf } from "../src/lib/content/schema";

const args = new Set(process.argv.slice(2));
const checkOnly = args.has("--check");
const withDrafts = args.has("--drafts");

const target = args.has("--production") ? "production" : args.has("--staging") ? "staging" : "local";
const D1_NAMES = { staging: "high-achivers-staging", production: "high-achivers-production" } as const;

/** SQL tables by name, for column checks and conflict targets. */
const tables = new Map<string, ReturnType<typeof getTableConfig>>();
for (const value of Object.values(schema)) {
  try {
    const config = getTableConfig(value as SQLiteTable);
    if (config?.name) tables.set(config.name, config);
  } catch {
    // not a table
  }
}

const literal = (v: unknown): string => {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "boolean") return v ? "1" : "0";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  if (typeof v === "string") return `'${v.replace(/'/g, "''")}'`;
  return literal(JSON.stringify(v));
};

/** One INSERT … ON CONFLICT DO UPDATE per row, keyed on the table's primary key. */
function upsertSql(table: string, rows: object[]): string[] {
  const config = tables.get(table);
  if (!config) throw new Error(`Unknown table ${table}`);
  const known = new Set(config.columns.map((c) => c.name));
  const pk = config.columns.filter((c) => c.primary).map((c) => c.name);
  const keys = pk.length ? pk : config.primaryKeys[0]?.columns.map((c) => c.name) ?? [];
  if (!keys.length) throw new Error(`${table} has no primary key`);
  return rows.map((row) => {
    const entries = Object.entries(row).filter(([, v]) => v !== undefined);
    for (const [k] of entries) if (!known.has(k)) throw new Error(`${table}: unknown column ${k}`);
    const cols = entries.map(([k]) => `"${k}"`).join(", ");
    const vals = entries.map(([, v]) => literal(v)).join(", ");
    const updates = entries.filter(([k]) => !keys.includes(k)).map(([k]) => `"${k}" = excluded."${k}"`);
    const conflict = updates.length ? `DO UPDATE SET ${updates.join(", ")}` : "DO NOTHING";
    return `INSERT INTO "${table}" (${cols}) VALUES (${vals}) ON CONFLICT (${keys.map((k) => `"${k}"`).join(", ")}) ${conflict};`;
  });
}

async function main() {
  const content = loadContent();
  const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
  console.log(
    `content/ is valid: ${count(content.syllabi.length, "qualification")}, ${count(content.concepts.length, "concept")}, ` +
      `${count(content.questions.length, "question")}, ${count(content.diagrams.length, "diagram")}.`,
  );
  if (checkOnly) return;

  const statements: string[] = [];
  const upsert = async (table: string, rows: object[]) => {
    if (!rows.length) return;
    statements.push(...upsertSql(table, rows));
    console.log(`  ${table}: ${rows.length}`);
  };

  // Catalogue and syllabus tree (always: it is the skeleton everything hangs off).
  const boards = new Map<string, object>();
  const subjects = new Map<string, object>();
  for (const s of content.syllabi) {
    boards.set(s.board.id, s.board);
    subjects.set(s.subject.id, s.subject);
  }
  await upsert("boards", [...boards.values()]);
  await upsert("subjects", [...subjects.values()]);
  await upsert("concepts", content.concepts);
  await upsert(
    "qualifications",
    content.syllabi.map((s) => ({ ...s.qualification, board_id: s.board.id, subject_id: s.subject.id })),
  );
  for (const s of content.syllabi) {
    const q = s.qualification.id;
    await upsert(
      "units",
      s.units.map((u, i) => ({ id: ids.unit(q, u.code), qualification_id: q, code: u.code, title: u.title, levels: u.levels, position: i })),
    );
    await upsert(
      "topics",
      s.units.flatMap((u) =>
        u.topics.map((t, i) => ({ id: ids.topic(q, u.code, t.code), unit_id: ids.unit(q, u.code), qualification_id: q, code: t.code, title: t.title, position: i })),
      ),
    );
    await upsert(
      "learning_outcomes",
      s.units.flatMap((u) =>
        u.topics.flatMap((t) =>
          t.outcomes.map((o, i) => ({
            id: ids.outcome(q, u.code, t.code, o.code),
            topic_id: ids.topic(q, u.code, t.code),
            qualification_id: q,
            code: o.code,
            statement: o.statement,
            levels: o.levels,
            concept_id: o.concept ?? null,
            position: i,
          })),
        ),
      ),
    );
  }

  // Question bank and diagrams: approved items only, unless --drafts.
  const wanted = <T extends { review_state?: "draft" | "review" | "approved" | "retired"; reviewed_by: string | null }>(items: T[]) =>
    items.filter((x) => withDrafts || reviewStateOf(x) === "approved");
  const questions = wanted(content.questions);
  const diagrams = wanted(content.diagrams);

  await upsert(
    "bank_questions",
    questions.map((x) => ({
      id: x.id,
      concept_id: x.outcome,
      type: x.type,
      levels: x.level,
      stem: x.stem,
      options: x.options ?? null,
      answer: x.answer,
      markscheme: x.markscheme,
      marks: x.marks,
      explanation: x.explanation,
      source: x.source,
      review_state: reviewStateOf(x),
    })),
  );
  await upsert(
    "bank_question_qualifications",
    questions.flatMap((x) => x.boards.map((b) => ({ question_id: x.id, qualification_id: b, syllabus_version: x.syllabus_version[b] ?? null }))),
  );
  await upsert(
    "diagrams",
    diagrams.map((x) => ({ id: x.id, concept_id: x.outcome, title: x.title, levels: x.level, task: x.task, answer: x.answer, review_state: reviewStateOf(x) })),
  );
  await upsert(
    "diagram_qualifications",
    diagrams.flatMap((x) => x.boards.map((b) => ({ diagram_id: x.id, qualification_id: b }))),
  );

  // Public pages show the catalogue: make every edge refetch them (docs/SCALING.md).
  statements.push(`INSERT INTO "cache_versions" ("name", "version") VALUES ('public', 2) ON CONFLICT ("name") DO UPDATE SET "version" = "version" + 1;`);
  mkdirSync(".data", { recursive: true });
  const file = ".data/content-import.sql";
  writeFileSync(file, statements.join("\n") + "\n");

  if (target === "local") {
    const db = createClient({ url: `file:${process.env.LOCAL_DB_FILE ?? ".data/local.db"}` });
    await db.executeMultiple(`PRAGMA foreign_keys = ON;\n${statements.join("\n")}`);
  } else {
    execFileSync("npx", ["wrangler", "d1", "execute", D1_NAMES[target], "--env", target, "--remote", "--yes", "--file", file], {
      stdio: "inherit",
      shell: process.platform === "win32",
    });
  }
  console.log(`Applied ${statements.length} statements to the ${target} database.`);

  const skipped = content.questions.length - questions.length + content.diagrams.length - diagrams.length;
  console.log(skipped ? `Done. ${skipped} draft item(s) not loaded (use --drafts on a test database).` : "Done.");
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
