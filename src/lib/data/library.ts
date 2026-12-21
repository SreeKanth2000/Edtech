import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { t } from "@/db";
import { canSearchLibrary, type Actor } from "@/lib/permissions";

export type LibraryHit = {
  chunk_id: string;
  resource_id: string;
  title: string;
  subject: string;
  grade: string;
  kind: string;
  page_number: number;
  content: string;
  rank: number;
};

// English words too common to help ranking (Postgres' plainto_tsquery dropped these).
const STOP = new Set(
  "a an and are as at be but by can do does for from has have how i if in into is it its of on or so than that the their them then there these this to was were what when where which who why will with would you your".split(" "),
);

/** The question as an FTS5 query: its words OR-ed together, each quoted (no FTS syntax can leak in). */
export function toFtsQuery(question: string): string | null {
  const words = [...new Set((question.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 1 && !STOP.has(w)))].slice(0, 32);
  return words.length ? words.map((w) => `"${w}"`).join(" OR ") : null;
}

/**
 * search_library: full-text search over ready library files, best first
 * (bm25; lower is better, so the rank is negated). Teachers and admins only.
 */
export async function searchLibrary(
  db: Db,
  actor: Actor,
  input: { query: string; subject: string | null; grade: string | null; limit: number },
): Promise<LibraryHit[]> {
  if (!canSearchLibrary(actor)) throw new Error("Only teachers can search the library");
  const q = toFtsQuery(input.query);
  if (!q) return [];
  const limit = Math.min(Math.max(Math.round(input.limit) || 8, 1), 20);
  return db.all<LibraryHit>(sql`
    select c.id as chunk_id, r.id as resource_id, r.title, r.subject, r.grade, r.kind,
           c.page_number, c.content, -bm25(resource_chunks_fts) as rank
    from resource_chunks_fts
    join resource_chunks c on c.rowid = resource_chunks_fts.rowid
    join resources r on r.id = c.resource_id
    where resource_chunks_fts match ${q}
      and r.status = 'ready'
      and (${input.subject} is null or r.subject = ${input.subject})
      and (${input.grade} is null or r.grade = ${input.grade})
    order by bm25(resource_chunks_fts), r.title, c.page_number, c.chunk_index
    limit ${limit}
  `);
}

/** Midnight today in India (UTC+5:30), as a Date. */
export function startOfIndianDay(now = new Date()) {
  const IST = 5.5 * 3600_000;
  const local = new Date(now.getTime() + IST);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - IST);
}

/**
 * claim_library_question: records the question only if the teacher is under
 * today's limit. One INSERT … SELECT … WHERE count < limit, so parallel
 * requests can't slip past the limit (D1 runs each statement atomically).
 */
export async function claimLibraryQuestion(
  db: Db,
  input: { teacherId: string; question: string; subject: string | null; grade: string | null; limit: number },
): Promise<{ questionId: string | null; usedToday: number }> {
  const L = t.libraryQuestions;
  const since = startOfIndianDay().getTime();
  const id = crypto.randomUUID();
  const now = Date.now();
  await db.run(sql`
    insert into library_questions (id, teacher_id, question, subject, grade, created_at)
    select ${id}, ${input.teacherId}, ${input.question}, ${input.subject}, ${input.grade}, ${now}
    where (select count(*) from library_questions where teacher_id = ${input.teacherId} and created_at >= ${since}) < ${input.limit}
  `);
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(L)
    .where(and(eq(L.teacherId, input.teacherId), sql`${L.createdAt} >= ${since}`));
  const claimed = await db.select({ id: L.id }).from(L).where(eq(L.id, id)).get();
  return { questionId: claimed ? id : null, usedToday: row?.n ?? 0 };
}
