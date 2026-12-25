import { and, eq, inArray, sql } from "drizzle-orm";
import { t, type Db } from "@/db";

/** The course's place in the catalogue: what the Paper maker defaults to. */
export type BankScope = {
  programmeId: string | null;
  boardId: string | null;
  subjectId: string | null;
  level: string | null;
  /** Subjects this teacher may draw from: those of the courses they teach. */
  allowedSubjects: string[];
};

export async function bankScope(db: Db, teacherId: string, courseId: string): Promise<BankScope> {
  const course = await db
    .select({ programmeId: t.offerings.programmeId, boardId: t.offerings.boardId, subjectId: t.offerings.subjectId, level: t.courses.level })
    .from(t.courses)
    .leftJoin(t.offerings, eq(t.offerings.id, t.courses.offeringId))
    .where(eq(t.courses.id, courseId))
    .get();
  const taught = await db
    .selectDistinct({ subjectId: t.offerings.subjectId })
    .from(t.courseTeachers)
    .innerJoin(t.courses, eq(t.courses.id, t.courseTeachers.courseId))
    .innerJoin(t.offerings, eq(t.offerings.id, t.courses.offeringId))
    .where(eq(t.courseTeachers.teacherId, teacherId));
  return {
    programmeId: course?.programmeId ?? null,
    boardId: course?.boardId ?? null,
    subjectId: course?.subjectId ?? null,
    level: course?.level ?? null,
    allowedSubjects: [...new Set([course?.subjectId, ...taught.map((x) => x.subjectId)].filter((x): x is string => !!x))],
  };
}

/** How many bank questions this course's subject has, by answer status. */
export async function bankCounts(db: Db, scope: BankScope) {
  if (!scope.subjectId) return { total: 0, answered: 0 };
  const Q = t.paperQuestions;
  const row = await db
    .select({ total: sql<number>`count(*)`, answered: sql<number>`coalesce(sum(case when ${Q.answerStatus} in ('official','printed') then 1 else 0 end), 0)` })
    .from(Q)
    .innerJoin(t.courseResources, eq(t.courseResources.id, Q.resourceId))
    .where(and(eq(Q.subjectId, scope.subjectId), scope.programmeId ? eq(Q.programmeId, scope.programmeId) : undefined, eq(t.courseResources.scope, "library")))
    .get();
  return { total: Number(row?.total ?? 0), answered: Number(row?.answered ?? 0) };
}

export const subjectNames = (db: Db, ids: string[]) =>
  ids.length ? db.select({ id: t.subjects.id, name: t.subjects.name }).from(t.subjects).where(inArray(t.subjects.id, ids)) : Promise.resolve([]);
