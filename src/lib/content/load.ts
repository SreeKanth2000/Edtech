import { readdirSync, readFileSync } from "node:fs";
import type { z } from "zod";
import { join } from "node:path";
import {
  conceptsFileSchema,
  diagramsFileSchema,
  questionsFileSchema,
  syllabusFileSchema,
  type Concept,
  type Diagram,
  type Question,
  type SyllabusFile,
} from "./schema";

/**
 * Reads and validates everything in content/. Node only (build time, the
 * import script and tests), never in the browser. Throws with the file name
 * and the problem when a file is malformed or points at something missing.
 */
export type Content = {
  concepts: Concept[];
  syllabi: SyllabusFile[];
  questions: Question[];
  diagrams: Diagram[];
};

const jsonFiles = (dir: string) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => join(dir, f));

function parse<T>(file: string, schema: z.ZodType<T>): T {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new Error(`${file}: not valid JSON (${(e as Error).message})`);
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`).join("\n");
    throw new Error(`${file}: does not match the content format\n${issues}`);
  }
  return result.data;
}

export function loadContent(root = join(process.cwd(), "content")): Content {
  const concepts = parse(join(root, "concepts.json"), conceptsFileSchema);
  const syllabi = jsonFiles(join(root, "syllabus")).map((f) => parse(f, syllabusFileSchema));
  const questions = jsonFiles(join(root, "questions")).flatMap((f) => parse(f, questionsFileSchema));
  const diagrams = jsonFiles(join(root, "diagrams")).flatMap((f) => parse(f, diagramsFileSchema));

  // Cross-file checks: every reference must point at something that exists.
  const problems: string[] = [];
  const conceptIds = new Set(concepts.map((c) => c.id));
  const qualIds = new Set<string>();
  const dup = (kind: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) problems.push(`duplicate ${kind} id "${id}"`);
      seen.add(id);
    }
  };
  dup("concept", concepts.map((c) => c.id));
  dup("qualification", syllabi.map((s) => s.qualification.id));
  dup("question", questions.map((q) => q.id));
  dup("diagram", diagrams.map((d) => d.id));

  const boards = new Map<string, string>();
  for (const s of syllabi) {
    qualIds.add(s.qualification.id);
    const known = boards.get(s.board.id);
    if (known && known !== s.board.name) problems.push(`board "${s.board.id}" has two names: "${known}" and "${s.board.name}"`);
    boards.set(s.board.id, s.board.name);
    for (const u of s.units) {
      dup(`topic in ${s.qualification.id} unit ${u.code}`, u.topics.map((t) => t.code));
      for (const t of u.topics)
        for (const o of t.outcomes)
          if (o.concept && !conceptIds.has(o.concept))
            problems.push(`${s.qualification.id} outcome "${o.code}" uses unknown concept "${o.concept}"`);
    }
    dup(`unit in ${s.qualification.id}`, s.units.map((u) => u.code));
  }
  for (const item of [...questions, ...diagrams]) {
    if (!conceptIds.has(item.outcome)) problems.push(`"${item.id}" uses unknown concept "${item.outcome}"`);
    for (const b of item.boards) if (!qualIds.has(b)) problems.push(`"${item.id}" lists unknown qualification "${b}"`);
  }
  if (problems.length) throw new Error(`content/ has problems:\n${problems.map((p) => `  - ${p}`).join("\n")}`);

  return { concepts, syllabi, questions, diagrams };
}

/** Stable row ids for the syllabus tree: '<qualification>:<unit>[.<topic>[.<outcome>]]'. */
export const ids = {
  unit: (qual: string, unit: string) => `${qual}:${unit}`,
  topic: (qual: string, unit: string, topic: string) => `${qual}:${unit}.${topic}`,
  outcome: (qual: string, unit: string, topic: string, outcome: string) => `${qual}:${unit}.${topic}.${outcome}`,
};
