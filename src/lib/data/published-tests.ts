import { and, count, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { t, type Db } from "@/db";
import { teacherCourseIds } from "@/lib/data/courses";
import { kindLabel } from "@/lib/assessment-kinds";
import { closedForAll } from "@/lib/quiz-window";

/** Where a published test stands for its students. */
export const TEST_STATUSES = ["scheduled", "open", "closed", "released"] as const;
export type TestStatus = (typeof TEST_STATUSES)[number];
export const TEST_STATUS_LABEL: Record<TestStatus, string> = {
  scheduled: "Scheduled",
  open: "Open",
  closed: "Closed",
  released: "Results released",
};

export type PublishedTest = {
  id: string;
  title: string;
  /** "Quiz" / "Test" / "Assessment". */
  type: string;
  courseId: string;
  courseTitle: string;
  batches: { id: string; name: string }[];
  publishedAt: Date | null;
  opensAt: Date | null;
  closesAt: Date | null;
  submissions: number;
  status: TestStatus;
};

/**
 * The status shown in the list:
 * - Scheduled: published, not open yet;
 * - Open: students can take it now;
 * - Results released: corrected sheets are out for everyone who submitted (released to all, to every
 *   batch it was posted to, or each submitted attempt's sheet is out);
 * - Closed: past its closing time, with some results not out yet (e.g. still being marked).
 */
export function testStatus(
  a: { opensAt: Date | null; closesAt: Date | null; resultsReleasedAt: Date | null },
  x: { batchesReleased: boolean; submissions: number; sheetsOut: number },
  now: Date,
): TestStatus {
  if (a.opensAt && now < a.opensAt) return "scheduled";
  const allOut = x.submissions > 0 && x.sheetsOut >= x.submissions;
  if (a.resultsReleasedAt || x.batchesReleased || (closedForAll(a.closesAt, now) && (allOut || x.submissions === 0))) return "released";
  if (a.closesAt && now >= a.closesAt) return "closed";
  return "open";
}

/**
 * Every published quiz, test and assessment in the teacher's courses, newest first, with its
 * batches, times, submission count and status. Filters: one course, one batch, one status.
 */
export async function publishedTests(
  db: Db,
  teacherId: string,
  f: { course?: string; batch?: string; status?: string } = {},
  now = new Date(),
): Promise<PublishedTest[]> {
  const all = await teacherCourseIds(db, teacherId);
  const courseIds = f.course ? all.filter((c) => c === f.course) : all;
  if (!courseIds.length) return [];
  const A = t.assessments;
  const AB = t.assessmentBatches;
  const AT = t.assessmentAttempts;

  const rows = await db
    .select({
      id: A.id,
      title: A.title,
      kind: A.kind,
      courseId: A.courseId,
      courseTitle: t.courses.title,
      legacyBatchId: A.batchId,
      publishedAt: A.publishedAt,
      opensAt: A.opensAt,
      closesAt: A.closesAt,
      resultsReleasedAt: A.resultsReleasedAt,
    })
    .from(A)
    .innerJoin(t.courses, eq(t.courses.id, A.courseId))
    .where(and(inArray(A.courseId, courseIds), eq(A.status, "published")))
    .orderBy(desc(A.publishedAt), desc(A.createdAt));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);

  const [posted, legacy, subs, out] = await Promise.all([
    db
      .select({ id: AB.assessmentId, batchId: AB.batchId, name: t.batches.name, releasedAt: AB.releasedAt })
      .from(AB)
      .innerJoin(t.batches, eq(t.batches.id, AB.batchId))
      .where(inArray(AB.assessmentId, ids)),
    db
      .select({ id: t.batches.id, name: t.batches.name })
      .from(t.batches)
      .where(inArray(t.batches.id, rows.map((r) => r.legacyBatchId).filter((x): x is string => Boolean(x)).concat("-"))),
    db.select({ id: AT.assessmentId, n: count() }).from(AT).where(inArray(AT.assessmentId, ids)).groupBy(AT.assessmentId),
    db
      .select({ id: AT.assessmentId, n: count() })
      .from(AT)
      .innerJoin(t.attemptGrades, eq(t.attemptGrades.attemptId, AT.id))
      .where(and(inArray(AT.assessmentId, ids), isNotNull(t.attemptGrades.publishedAt)))
      .groupBy(AT.assessmentId),
  ]);
  const subBy = new Map(subs.map((s) => [s.id, Number(s.n)]));
  const outBy = new Map(out.map((s) => [s.id, Number(s.n)]));
  const legacyName = new Map(legacy.map((b) => [b.id, b.name]));

  const list = rows.map((r): PublishedTest => {
    const own = posted.filter((p) => p.id === r.id);
    const batches = own.length
      ? own.map((p) => ({ id: p.batchId, name: p.name }))
      : r.legacyBatchId && legacyName.has(r.legacyBatchId)
        ? [{ id: r.legacyBatchId, name: legacyName.get(r.legacyBatchId)! }]
        : [];
    const submissions = subBy.get(r.id) ?? 0;
    return {
      id: r.id,
      title: r.title,
      type: kindLabel(r.kind),
      courseId: r.courseId,
      courseTitle: r.courseTitle,
      batches,
      publishedAt: r.publishedAt,
      opensAt: r.opensAt,
      closesAt: r.closesAt,
      submissions,
      status: testStatus(r, { batchesReleased: own.length > 0 && own.every((p) => p.releasedAt), submissions, sheetsOut: outBy.get(r.id) ?? 0 }, now),
    };
  });
  return list.filter((x) => (!f.batch || x.batches.some((b) => b.id === f.batch)) && (!f.status || x.status === f.status));
}
