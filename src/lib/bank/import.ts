import { and, asc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { t, type Db } from "@/db";
import type { PaperKind } from "@/db/schema";
import { paperInfo, type PaperInfo } from "./names";
import { keywords, mapTopic, normaliseNumber, readAnswerKey, readMarkScheme, splitAnswerSection, splitQuestions, type Page, type ParsedQuestion } from "./parse";

/*
 * Builds the question bank from past papers, mark schemes and MCQ files that
 * are already in the Resource Library (their text was read at upload). No AI:
 * the rules in ./parse split questions and read answers.
 *
 *   question paper / MCQ paper → questions (answers from a matching mark scheme)
 *   mark scheme                → official answers for its question paper
 *   topic-wise MCQs            → questions with the printed answer list
 *
 * MCQs with no known answer get a suggested one (marked *, for a teacher to
 * check) from the course notes; a mark scheme added later replaces it.
 */

export type FileResult = { kind: PaperKind | null; questions: number; answers: number; suggested: number };

type Resource = typeof t.courseResources.$inferSelect;

/** The kind of paper a file is: what an admin set, else what its name says. */
export function kindOf(r: Pick<Resource, "paperKind" | "fileName" | "title">): PaperKind | null {
  return r.paperKind ?? paperInfo(r.fileName).kind ?? paperInfo(r.title).kind;
}

function infoOf(r: Pick<Resource, "fileName" | "title">): PaperInfo {
  const a = paperInfo(r.fileName);
  return a.paperKey || a.kind ? a : paperInfo(r.title);
}

async function pagesOf(db: Db, resourceId: string): Promise<Page[]> {
  return db
    .select({ page: t.courseResourcePages.page, text: t.courseResourcePages.text })
    .from(t.courseResourcePages)
    .where(eq(t.courseResourcePages.resourceId, resourceId))
    .orderBy(asc(t.courseResourcePages.page));
}

/** Syllabus topics for a subject: the catalogue's list, else the chapter titles of its courses. */
export async function topicsFor(db: Db, r: Pick<Resource, "programmeId" | "subjectId" | "courseId">): Promise<string[]> {
  if (r.subjectId) {
    const offerings = await db
      .select({ topics: t.offerings.topics })
      .from(t.offerings)
      .where(and(eq(t.offerings.subjectId, r.subjectId), r.programmeId ? eq(t.offerings.programmeId, r.programmeId) : undefined));
    const topics = [...new Set(offerings.flatMap((o) => o.topics ?? []))];
    if (topics.length) return topics;
  }
  const chapters = await db
    .select({ title: t.chapters.title })
    .from(t.chapters)
    .innerJoin(t.courses, eq(t.courses.id, t.chapters.courseId))
    .where(
      r.subjectId
        ? or(eq(t.chapters.courseId, r.courseId), sql`${t.courses.offeringId} in (select id from offerings where subject_id = ${r.subjectId})`)
        : eq(t.chapters.courseId, r.courseId),
    );
  return [...new Set(chapters.map((c) => c.title.replace(/^Unit \d+:\s*/, "")))];
}

/** "Inflation topic MCQs (with answers)" → "Inflation". */
function topicFromTitle(title: string): string {
  return title
    .replace(/\.[a-z]+$/i, "")
    .replace(/\b(topic(al|-?wise)?|mcqs?|multiple[\s-]*choice|questions?|answers?|with|and|worksheet|igcse|gcse|o level|a level|as level|ib|ap|cambridge|edexcel|\d{4})\b/gi, " ")
    .replace(/[_()[\]-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function insertQuestions(db: Db, r: Resource, info: PaperInfo, qs: ParsedQuestion[], topicOf: (q: ParsedQuestion) => string | null, key?: Map<number, number>) {
  await db.delete(t.paperQuestions).where(eq(t.paperQuestions.resourceId, r.id));
  const rows = qs.map((q) => {
    const n = Number(q.number.match(/^\d+/)?.[0]);
    const printed = key?.get(n);
    return {
      resourceId: r.id,
      programmeId: r.programmeId,
      boardId: r.boardId,
      subjectId: r.subjectId,
      level: r.level ?? info.level,
      paper: info.paper,
      session: info.session,
      paperKey: info.paperKey,
      number: q.number,
      position: q.position,
      topic: topicOf(q),
      marks: q.marks,
      type: q.type,
      prompt: q.prompt.slice(0, 12000),
      options: q.options,
      correct: q.type === "mcq" && printed !== undefined && printed < q.options.length ? printed : null,
      answerStatus: (q.type === "mcq" && printed !== undefined ? "printed" : "none") as "printed" | "none",
      answerResourceId: printed !== undefined ? r.id : null,
      page: q.page,
    };
  });
  // A few rows per statement (D1 caps bound parameters).
  for (let i = 0; i < rows.length; i += 4) await db.insert(t.paperQuestions).values(rows.slice(i, i + 4));
  return rows.filter((x) => x.answerStatus === "printed").length;
}

/** Applies a mark scheme to the questions of its paper. Returns how many got an official answer. */
async function applyMarkScheme(db: Db, ms: Resource, paperKey: string): Promise<number> {
  const pages = await pagesOf(db, ms.id);
  const all = pages.map((p) => p.text).join("\n");
  const mcqKey = readAnswerKey(all);
  const written = readMarkScheme(pages);
  const qs = await db
    .select({ id: t.paperQuestions.id, number: t.paperQuestions.number, type: t.paperQuestions.type, options: t.paperQuestions.options })
    .from(t.paperQuestions)
    .where(eq(t.paperQuestions.paperKey, paperKey));
  let n = 0;
  for (const q of qs) {
    if (q.type === "mcq") {
      const idx = mcqKey.get(Number(q.number.match(/^\d+/)?.[0]));
      if (idx === undefined || idx >= q.options.length) continue;
      await db.update(t.paperQuestions).set({ correct: idx, answerStatus: "official", answerResourceId: ms.id }).where(eq(t.paperQuestions.id, q.id));
      n++;
      continue;
    }
    const num = normaliseNumber(q.number);
    // "1(a)(ii)" may be marked under "1(a)(ii)", or only under its part "1(a)".
    const hit = written.get(num) ?? written.get(num.replace(/\([ivx]+\)$/, "")) ?? written.get(num.replace(/\(.*$/, ""));
    if (!hit) continue;
    await db.update(t.paperQuestions).set({ answer: hit.text, answerStatus: "official", answerResourceId: ms.id }).where(eq(t.paperQuestions.id, q.id));
    n++;
  }
  return n;
}

/**
 * Suggests answers for this file's MCQs that have none: the option whose words
 * appear most often alongside the question's words in the subject's notes and
 * textbooks. Marked "suggested" so teachers check it (shown with *).
 */
export async function suggestAnswers(db: Db, resourceId: string): Promise<number> {
  const qs = await db
    .select()
    .from(t.paperQuestions)
    .where(and(eq(t.paperQuestions.resourceId, resourceId), eq(t.paperQuestions.type, "mcq"), eq(t.paperQuestions.answerStatus, "none")));
  let n = 0;
  for (const q of qs) {
    const stemWords = keywords(q.prompt).slice(0, 6);
    if (!stemWords.length) continue;
    const scores: number[] = [];
    for (const option of q.options) {
      const ow = keywords(option).slice(0, 4);
      if (!ow.length) {
        scores.push(0);
        continue;
      }
      const match = `(${stemWords.map((w) => `"${w}"`).join(" OR ")}) AND (${ow.map((w) => `"${w}"`).join(" OR ")})`;
      const rows = await db.all<{ n: number }>(sql`
        select count(*) as n from course_resource_pages_fts f
        join course_resource_pages p on p.rowid = f.rowid
        join course_resources r on r.id = p.resource_id
        where course_resource_pages_fts match ${match}
          and r.paper_kind is null
          and (${q.subjectId} is null or r.subject_id = ${q.subjectId} or r.course_id in (select course_id from course_resources where id = ${resourceId}))
      `);
      scores.push(rows[0]?.n ?? 0);
    }
    const best = Math.max(...scores);
    // Only when one option clearly leads.
    if (best === 0 || scores.filter((s) => s === best).length > 1) continue;
    await db
      .update(t.paperQuestions)
      .set({ correct: scores.indexOf(best), answerStatus: "suggested", explanation: q.explanation ?? "Suggested from the course notes: check before using." })
      .where(eq(t.paperQuestions.id, q.id));
    n++;
  }
  return n;
}

/** Reads one file into the bank. Safe to repeat: a file's earlier questions are replaced. */
export async function importFile(db: Db, resourceId: string): Promise<FileResult> {
  const r = await db.select().from(t.courseResources).where(eq(t.courseResources.id, resourceId)).get();
  if (!r) return { kind: null, questions: 0, answers: 0, suggested: 0 };
  const kind = kindOf(r);
  const info = infoOf(r);
  let questions = 0;
  let answers = 0;
  let suggested = 0;

  if (r.status === "ready" && kind) {
    const pages = await pagesOf(db, r.id);
    const topics = await topicsFor(db, r);
    if (kind === "question_paper" || kind === "mcq_paper") {
      const qs = splitQuestions(pages);
      await insertQuestions(db, r, info, qs, (q) => mapTopic(q.prompt, topics));
      questions = qs.length;
      // Its mark scheme may already be in the library.
      if (info.paperKey) {
        const schemes = await db
          .select()
          .from(t.courseResources)
          .where(
            and(
              eq(t.courseResources.status, "ready"),
              // Same subject only: keeps this quick with thousands of files.
              r.subjectId ? eq(t.courseResources.subjectId, r.subjectId) : undefined,
              or(eq(t.courseResources.paperKind, "mark_scheme"), isNull(t.courseResources.paperKind)),
            ),
          );
        for (const ms of schemes) if (kindOf(ms) === "mark_scheme" && infoOf(ms).paperKey === info.paperKey) answers += await applyMarkScheme(db, ms, info.paperKey);
      }
    } else if (kind === "topic_mcq") {
      const { questions: qPages, key } = splitAnswerSection(pages);
      const qs = splitQuestions(qPages).filter((q) => q.type === "mcq");
      const fileTopic = mapTopic(topicFromTitle(r.title), topics) ?? (topicFromTitle(r.title) || null);
      answers = await insertQuestions(db, r, { ...info, paper: null, paperKey: null }, qs, (q) => mapTopic(q.prompt, topics) ?? fileTopic, key);
      questions = qs.length;
    } else if (kind === "mark_scheme" && info.paperKey) {
      answers = await applyMarkScheme(db, r, info.paperKey);
    }
    if (kind !== "mark_scheme") suggested = await suggestAnswers(db, r.id);
  }

  await db
    .update(t.courseResources)
    .set({ paperKind: kind, bankedAt: new Date(), bankCount: kind === "mark_scheme" ? answers : questions })
    .where(eq(t.courseResources.id, r.id));
  return { kind, questions, answers, suggested };
}

/** Files to read on "Update question bank": papers not read yet, or changed since. All of them with `all`. */
export async function pendingFiles(db: Db, all = false): Promise<string[]> {
  const rows = await db
    .select({ id: t.courseResources.id, paperKind: t.courseResources.paperKind, fileName: t.courseResources.fileName, title: t.courseResources.title, bankedAt: t.courseResources.bankedAt, updatedAt: t.courseResources.updatedAt })
    .from(t.courseResources)
    .where(and(eq(t.courseResources.status, "ready"), all ? undefined : or(isNull(t.courseResources.bankedAt), sql`${t.courseResources.updatedAt} > ${t.courseResources.bankedAt}`)));
  // Question papers first, so their mark schemes find them.
  const order: Record<string, number> = { question_paper: 0, mcq_paper: 0, topic_mcq: 1, mark_scheme: 2 };
  return rows
    .map((r) => ({ id: r.id, kind: kindOf(r) }))
    .filter((r) => r.kind)
    .sort((a, b) => order[a.kind!] - order[b.kind!])
    .map((r) => r.id);
}

/** Counts for the admin page. */
export async function bankStats(db: Db) {
  const rows = await db
    .select({ subjectId: t.paperQuestions.subjectId, programmeId: t.paperQuestions.programmeId, status: t.paperQuestions.answerStatus, type: t.paperQuestions.type, n: sql<number>`count(*)` })
    .from(t.paperQuestions)
    .groupBy(t.paperQuestions.subjectId, t.paperQuestions.programmeId, t.paperQuestions.answerStatus, t.paperQuestions.type);
  const files = await db
    .select({ id: t.courseResources.id, title: t.courseResources.title, paperKind: t.courseResources.paperKind, bankedAt: t.courseResources.bankedAt, bankCount: t.courseResources.bankCount, courseTitle: t.courses.title })
    .from(t.courseResources)
    .innerJoin(t.courses, eq(t.courses.id, t.courseResources.courseId))
    .where(isNotNull(t.courseResources.paperKind))
    .orderBy(t.courseResources.title);
  return { rows, files };
}

