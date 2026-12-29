import type { Metadata } from "next";
import { and, asc, eq, inArray } from "drizzle-orm";
import { PageHeader } from "@/components/app-shell";
import { PublishedTests } from "@/components/published-tests";
import { getDb, t } from "@/db";
import { requireRole } from "@/lib/auth";
import { teacherCourses } from "@/lib/data/courses";
import { publishedTests } from "@/lib/data/published-tests";

export const metadata: Metadata = { title: "Tests/Assessments" };

/** Every quiz, test and assessment the teacher has published, across their courses. */
export default async function TeacherTests({ searchParams }: { searchParams: Promise<{ course?: string; batch?: string; status?: string }> }) {
  const [user, q] = await Promise.all([requireRole("teacher"), searchParams]);
  const db = getDb();
  const courses = await teacherCourses(db, user.id);
  const ids = courses.map((c) => c.id);
  // Filter options: the teacher's own batches, in the chosen course if there is one.
  const batches = ids.length
    ? await db
        .select({ id: t.batches.id, name: t.batches.name })
        .from(t.batches)
        .where(and(inArray(t.batches.courseId, q.course && ids.includes(q.course) ? [q.course] : ids), eq(t.batches.teacherId, user.id)))
        .orderBy(asc(t.batches.name))
    : [];
  const rows = await publishedTests(db, user.id, q);
  return (
    <>
      <PageHeader
        title="Tests/Assessments"
        description="Every quiz, test and assessment you've published, with its batches, open and close times, submissions and status. Build new ones from each course's chat."
      />
      <PublishedTests rows={rows} action="/teach/tests" courses={courses.map((c) => ({ id: c.id, title: c.title }))} batches={batches} current={q} />
    </>
  );
}
