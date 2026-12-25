import { and, eq, inArray, isNull, notInArray, or, sql, type SQL } from "drizzle-orm";
import { t, type Db } from "@/db";
import type { PaperQuestionType } from "@/db/schema";
import type { QuestionKind } from "./intent";

/*
 * Picks questions from the bank for the Paper maker: by subject, programme,
 * board, level, paper, question kind and topic, best-answered first, to a
 * question count or a mark total. No AI.
 */

export type Criteria = {
  subjectId: string | null;
  programmeId: string | null;
  boardId: string | null;
  level: string | null;
  paper: string | null;
  topic: string | null;
  /** Several syllabus topics ticked in the filters. */
  topics?: string[];
  kind: QuestionKind;
  count: number | null;
  totalMarks: number | null;
  marksEach: number | null;
  /** Bank questions come from library files, plus this teacher's own private files. */
  viewerId?: string | null;
};

export type BankItem = {
  id: string;
  number: string;
  prompt: string;
  options: string[];
  correct: number | null;
  answer: string | null;
  answerStatus: "official" | "printed" | "suggested" | "none";
  explanation: string | null;
  marks: number;
  type: PaperQuestionType;
  topic: string | null;
  paper: string | null;
  session: string | null;
  level: string | null;
  /** Where it came from: file + page. */
  source: { resourceId: string; title: string; page: number };
  /** The mark scheme or answer list its answer came from. */
  answerSource: { resourceId: string; title: string } | null;
};

/** "market failure" → every word must appear (stemmed by the index). */
export function topicMatch(topic: string): string | null {
  const words = (topic.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 2 && !["and", "the", "of", "for"].includes(w)).slice(0, 6);
  return words.length ? words.map((w) => `"${w}"*`).join(" AND ") : null;
}

const STATUS_RANK = sql`case ${t.paperQuestions.answerStatus} when 'official' then 0 when 'printed' then 0 when 'suggested' then 1 else 2 end`;

export async function findCandidates(db: Db, c: Criteria, exclude: string[] = [], limit = 200): Promise<BankItem[]> {
  const Q = t.paperQuestions;
  const where: (SQL | undefined)[] = [
    c.subjectId ? eq(Q.subjectId, c.subjectId) : undefined,
    c.programmeId ? eq(Q.programmeId, c.programmeId) : undefined,
    c.boardId ? or(eq(Q.boardId, c.boardId), isNull(Q.boardId)) : undefined,
    // A level "as" also takes untagged questions; "full" takes AS and A2.
    c.level && c.level !== "full" ? or(eq(Q.level, c.level), isNull(Q.level)) : undefined,
    c.paper ? eq(Q.paper, c.paper) : undefined,
    c.kind === "mcq" ? eq(Q.type, "mcq") : c.kind === "written" ? sql`${Q.type} <> 'mcq'` : undefined,
    c.marksEach ? eq(Q.marks, c.marksEach) : undefined,
    exclude.length ? notInArray(Q.id, exclude) : undefined,
    c.viewerId
      ? or(eq(t.courseResources.scope, "library"), eq(t.courseResources.uploadedBy, c.viewerId))
      : eq(t.courseResources.scope, "library"),
  ];
  const topics = [c.topic, ...(c.topics ?? [])].filter((x): x is string => !!x);
  if (topics.length) {
    const matches = topics.map(topicMatch).filter((x): x is string => !!x);
    const fts = matches.length ? `(${matches.join(") OR (")})` : null;
    where.push(
      or(
        ...topics.map((tp) => sql`lower(coalesce(${Q.topic}, '')) = ${tp.toLowerCase()}`),
        fts ? sql`${Q}.rowid in (select rowid from paper_questions_fts where paper_questions_fts match ${fts})` : undefined,
      ),
    );
  }

  const rows = await db
    .select({
      q: Q,
      title: t.courseResources.title,
      fileName: t.courseResources.fileName,
    })
    .from(Q)
    .innerJoin(t.courseResources, eq(t.courseResources.id, Q.resourceId))
    .where(and(...where))
    .orderBy(STATUS_RANK, sql`random()`)
    .limit(limit);

  const answerIds = [...new Set(rows.map((r) => r.q.answerResourceId).filter((x): x is string => !!x))];
  const answerFiles = answerIds.length
    ? await db.select({ id: t.courseResources.id, title: t.courseResources.title, fileName: t.courseResources.fileName }).from(t.courseResources).where(inArray(t.courseResources.id, answerIds))
    : [];
  const fileLabel = (f: { title: string; fileName: string }) => f.title;
  const answerTitle = new Map(answerFiles.map((f) => [f.id, fileLabel(f)]));

  return rows.map(({ q, title, fileName }) => ({
    id: q.id,
    number: q.number,
    prompt: q.prompt,
    options: q.options,
    correct: q.correct,
    answer: q.answer,
    answerStatus: q.answerStatus,
    explanation: q.explanation,
    marks: q.marks,
    type: q.type,
    topic: q.topic,
    paper: q.paper,
    session: q.session,
    level: q.level,
    source: { resourceId: q.resourceId, title: fileLabel({ title, fileName }), page: q.page },
    answerSource: q.answerResourceId ? { resourceId: q.answerResourceId, title: answerTitle.get(q.answerResourceId) ?? "Answer list" } : null,
  }));
}

/**
 * Chooses from candidates: `count` questions, or up to `totalMarks` (fitting
 * the largest that still fit, then filling the gap). Without either, 10.
 */
export function choose(candidates: BankItem[], c: Pick<Criteria, "count" | "totalMarks">): BankItem[] {
  if (c.totalMarks) {
    const picked: BankItem[] = [];
    let left = c.totalMarks;
    const byMarks = [...candidates].sort((a, b) => b.marks - a.marks);
    // Large questions first, but never more than half the paper in one go.
    for (const q of byMarks) {
      if (c.count && picked.length >= c.count) break;
      if (q.marks <= left && (q.marks <= c.totalMarks / 2 || c.totalMarks <= 10)) {
        picked.push(q);
        left -= q.marks;
      }
      if (left === 0) break;
    }
    // Keep the bank's order (best-answered, mixed) rather than biggest first.
    const ids = new Set(picked.map((q) => q.id));
    return candidates.filter((q) => ids.has(q.id));
  }
  return candidates.slice(0, Math.max(1, Math.min(c.count ?? 10, 60)));
}

/** One replacement like `q`: same kind, marks and topic where possible. */
export async function findSwap(db: Db, base: Criteria, q: BankItem, exclude: string[]): Promise<BankItem | null> {
  const kind: QuestionKind = q.type === "mcq" ? "mcq" : "written";
  const tries: Criteria[] = [
    { ...base, kind, marksEach: q.marks, topic: q.topic ?? base.topic, topics: [] },
    { ...base, kind, marksEach: q.marks, topics: base.topics },
    { ...base, kind, marksEach: q.marks, topic: null, topics: [], paper: null },
    { ...base, kind, marksEach: null, topic: q.topic ?? base.topic, topics: [] },
  ];
  for (const c of tries) {
    const [hit] = await findCandidates(db, c, exclude, 1);
    if (hit) return hit;
  }
  return null;
}
