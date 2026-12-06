/**
 * Loads the reviewed files in content/ into the database (docs/requirements.pdf,
 * deployment step 12). Safe to run again: rows are upserted by their ids.
 *
 *   npm run content:check            validate only, no database needed
 *   npm run content:import           syllabus + approved questions and diagrams
 *   npm run content:import -- --drafts   also load drafts (test databases only)
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.
 * The service role bypasses row-level security, so this runs on your computer
 * or in CI, never in the browser.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { ids, loadContent } from "../src/lib/content/load";
import { reviewStateOf } from "../src/lib/content/schema";

const args = new Set(process.argv.slice(2));
const checkOnly = args.has("--check");
const withDrafts = args.has("--drafts");

function loadEnvFile() {
  const file = join(process.cwd(), ".env.local");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

async function main() {
  const content = loadContent();
  const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
  console.log(
    `content/ is valid: ${count(content.syllabi.length, "qualification")}, ${count(content.concepts.length, "concept")}, ` +
      `${count(content.questions.length, "question")}, ${count(content.diagrams.length, "diagram")}.`,
  );
  if (checkOnly) return;

  loadEnvFile();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  const db = createClient(url, key, { auth: { persistSession: false } });

  const upsert = async (table: string, rows: object[]) => {
    if (!rows.length) return;
    const { error } = await db.from(table).upsert(rows);
    if (error) throw new Error(`${table}: ${error.message}`);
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

  const skipped = content.questions.length - questions.length + content.diagrams.length - diagrams.length;
  console.log(skipped ? `Done. ${skipped} draft item(s) not loaded (use --drafts on a test database).` : "Done.");
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
