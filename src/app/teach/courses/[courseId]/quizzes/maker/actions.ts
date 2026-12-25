"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { t } from "@/db";
import { isAssessmentKind, type AssessmentKind } from "@/lib/assessment-kinds";
import { shingles, type Finding } from "@/lib/bank/checks";
import { bankScope, subjectNames } from "@/lib/bank/scope";
import { choose, findCandidates, findSwap, type BankItem, type Criteria } from "@/lib/bank/select";
import { errorMessage, teacherForCourse, UserError } from "@/lib/teaching/access";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** What the filters or the request box asked for. Missing parts default to this course. */
export type FindInput = Omit<Criteria, "viewerId">;

async function criteriaFor(courseId: string, input: FindInput) {
  const { user, db } = await teacherForCourse(courseId);
  const scope = await bankScope(db, user.id, courseId);
  const subjectId = input.subjectId ?? scope.subjectId;
  if (subjectId && !scope.allowedSubjects.includes(subjectId)) {
    const names = await subjectNames(db, scope.allowedSubjects);
    throw new UserError(`You can use the question bank for the subjects you teach: ${names.map((n) => n.name).join(", ") || "none yet"}.`);
  }
  const sameSubject = subjectId === scope.subjectId;
  const criteria: Criteria = {
    ...input,
    subjectId,
    programmeId: input.programmeId ?? (sameSubject ? scope.programmeId : null),
    boardId: input.boardId ?? (sameSubject && !input.programmeId ? scope.boardId : null),
    level: input.level ?? (sameSubject ? scope.level : null),
    viewerId: user.id,
  };
  return { db, user, criteria };
}

/** Questions for a new or longer paper. */
export async function findQuestions(courseId: string, input: FindInput, exclude: string[]): Promise<Result<{ items: BankItem[]; available: number }>> {
  try {
    const { db, criteria } = await criteriaFor(courseId, input);
    const pool = await findCandidates(db, criteria, exclude, 300);
    const items = choose(pool, criteria);
    return { ok: true, items, available: pool.length };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** A replacement for one question: same kind, marks and topic where the bank has one. */
export async function swapQuestion(courseId: string, input: FindInput, item: BankItem, exclude: string[]): Promise<Result<{ item: BankItem | null }>> {
  try {
    const { db, criteria } = await criteriaFor(courseId, input);
    return { ok: true, item: await findSwap(db, criteria, item, [...new Set([...exclude, item.id])]) };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/**
 * Copied wording: looks for 8-word runs of each question in the other files
 * uploaded to the library (textbooks, notes), not the paper it came from or
 * its mark scheme. A hit means the wording should be rewritten before sharing.
 */
export async function checkCopiedWording(
  courseId: string,
  items: { prompt: string; sourceId: string | null; answerSourceId: string | null }[],
): Promise<Result<{ findings: Finding[] }>> {
  try {
    const { db, user } = await teacherForCourse(courseId);
    const findings: Finding[] = [];
    for (const [i, q] of items.slice(0, 60).entries()) {
      const own = [q.sourceId, q.answerSourceId].filter((x): x is string => !!x);
      for (const run of shingles(q.prompt)) {
        const hit = await db
          .select({ title: t.courseResources.title, page: t.courseResourcePages.page })
          .from(t.courseResourcePages)
          .innerJoin(t.courseResources, eq(t.courseResources.id, t.courseResourcePages.resourceId))
          .where(
            and(
              sql`${t.courseResourcePages}.rowid in (select rowid from course_resource_pages_fts where course_resource_pages_fts match ${`"${run}"`})`,
              sql`${t.courseResources.paperKind} is null`,
              own.length ? notInArray(t.courseResources.id, own) : undefined,
              sql`(${t.courseResources.scope} = 'library' or ${t.courseResources.uploadedBy} = ${user.id})`,
            ),
          )
          .limit(1)
          .all();
        if (hit[0]) {
          findings.push({ level: "warn", question: i + 1, text: `Question ${i + 1} uses the same words as "${hit[0].title}", page ${hit[0].page}. Rewrite it before sharing.` });
          break;
        }
      }
    }
    if (!findings.length) findings.push({ level: "ok", text: "No wording copied from the textbooks and notes in the library." });
    return { ok: true, findings };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export type SaveItem = {
  bankId: string | null;
  prompt: string;
  options: string[];
  correct: number | null;
  answer: string | null;
  explanation: string | null;
  marks: number;
  type: BankItem["type"];
};

const OPTION_IDS = ["a", "b", "c", "d", "e", "f"];

/** Saves the paper into Quizzes as a Quiz, Test or Assessment, as a draft or published to a batch. */
export async function savePaper(
  courseId: string,
  input: { title: string; kind: AssessmentKind; chapterId: string; batchId: string | null; publish: boolean; items: SaveItem[] },
): Promise<Result<{ assessmentId: string }>> {
  try {
    const { db, user } = await teacherForCourse(courseId);
    const title = input.title.trim().slice(0, 160);
    if (!title) return { ok: false, error: "Give it a title." };
    if (!isAssessmentKind(input.kind)) return { ok: false, error: "Choose Quiz, Test or Assessment." };
    if (!input.items.length) return { ok: false, error: "Add questions first." };
    if (input.items.length > 60) return { ok: false, error: "A paper can have up to 60 questions." };
    const chapter = await db.select({ id: t.chapters.id }).from(t.chapters).where(and(eq(t.chapters.id, input.chapterId), eq(t.chapters.courseId, courseId))).get();
    if (!chapter) return { ok: false, error: "Choose a chapter of this course." };
    if (input.batchId) {
      // Only the teacher's own batches of this course.
      const b = await db.select({ id: t.batches.id }).from(t.batches).where(and(eq(t.batches.id, input.batchId), eq(t.batches.courseId, courseId), eq(t.batches.teacherId, user.id))).get();
      if (!b) return { ok: false, error: "Choose one of your batches of this course." };
    }
    const questions = input.items.map((q) => {
      const mcq = q.type === "mcq" && q.options.length >= 2 && q.correct !== null && q.correct < q.options.length;
      const options = mcq ? q.options.slice(0, OPTION_IDS.length).map((label, i) => ({ id: OPTION_IDS[i], label: label.slice(0, 500) })) : [];
      return {
        type: mcq ? ("mcq" as const) : ("short_answer" as const),
        difficulty: "medium" as const,
        prompt: q.prompt.trim().slice(0, 8000) || "Question",
        options,
        answer: mcq ? options[q.correct!].id : q.answer?.trim() || "No answer yet: mark by hand.",
        explanation: q.explanation?.trim() || null,
        marks: Math.min(Math.max(Math.round(q.marks) || 1, 1), 50),
      };
    });
    const bankIds = input.items.map((q) => q.bankId).filter((x): x is string => !!x);
    if (bankIds.length) {
      // Bank ids must be real questions (they're stored for the references).
      const known = await db.select({ id: t.paperQuestions.id }).from(t.paperQuestions).where(inArray(t.paperQuestions.id, bankIds.slice(0, 60)));
      if (known.length !== new Set(bankIds).size) throw new UserError("Some questions are no longer in the bank. Swap them and try again.");
    }
    const assessmentId = crypto.randomUUID();
    await db.batch([
      db.insert(t.assessments).values({
        id: assessmentId,
        courseId,
        chapterId: chapter.id,
        batchId: input.batchId,
        kind: input.kind,
        title,
        status: input.publish ? "published" : "draft",
        publishedAt: input.publish ? new Date() : null,
        lessonIds: [],
        settings: { manual: true, fromBank: bankIds },
        createdBy: user.id,
      }),
      ...questions.map((q, position) => db.insert(t.assessmentQuestions).values({ ...q, assessmentId, position })),
    ]);
    revalidatePath(`/teach/courses/${courseId}`, "layout");
    if (input.publish) revalidatePath("/learn", "layout");
    return { ok: true, assessmentId };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
