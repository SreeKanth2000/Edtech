import { ViewTransition } from "react";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { ButtonLink } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { getDb, t } from "@/db";
import { getCatalogue } from "@/lib/programmes";
import { courseContext } from "@/lib/course-label";
import { EnrolledNotice } from "./enrolled-notice";

export const metadata: Metadata = { title: "My courses" };

type Course = {
  id: string;
  slug: string;
  title: string;
  subject: string;
  offeringId: string | null;
  level: string | null;
  batch: string | null;
  teacher: string | null;
};

export default async function MyCourses({ searchParams }: { searchParams: Promise<{ enrolled?: string }> }) {
  const user = await requireRole("student");
  const { enrolled } = await searchParams;
  const C = t.courses;
  const teacher = alias(t.profiles, "teacher");
  const [courses, cat]: [Course[], Awaited<ReturnType<typeof getCatalogue>>] = await Promise.all([
    getDb()
      .select({
        id: C.id,
        slug: C.slug,
        title: C.title,
        subject: C.subject,
        offeringId: C.offeringId,
        level: C.level,
        batch: t.batches.name,
        teacher: teacher.fullName,
      })
      .from(t.enrolments)
      .innerJoin(C, eq(C.id, t.enrolments.courseId))
      .leftJoin(t.batches, eq(t.batches.id, t.enrolments.batchId))
      .leftJoin(teacher, eq(teacher.id, t.batches.teacherId))
      .where(eq(t.enrolments.studentId, user.id))
      .orderBy(desc(t.enrolments.createdAt)),
    getCatalogue(),
  ]);

  const joined = enrolled ? courses.find((c) => c.slug === enrolled) : undefined;

  return (
    <>
      <PageHeader title="My courses" description="All the courses you're enrolled in." />
      {joined && <EnrolledNotice title={joined.title} slug={joined.slug} />}
      {courses.length === 0 ? (
        <EmptyState
          title="No courses yet"
          body="Browse Economics, Business and Accounting courses for IGCSE, O Level, AS & A Level, IB Diploma and AP."
          action={<ButtonLink href="/courses">Browse courses</ButtonLink>}
        />
      ) : (
        <>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => (
            <li key={c.id}>
              <Link
                href={`/learn/courses/${c.slug}`}
                className={`block lift rounded-2xl border bg-surface p-5 transition-colors hover:border-brand-strong/40 ${c.slug === joined?.slug ? "border-success/60 ring-2 ring-success/20" : "border-line"}`}
              >
                <p className="text-xs font-semibold text-brand-strong uppercase tracking-wide">
                  {courseContext(cat, c) || c.subject}
                </p>
                <ViewTransition name={`course-${c.slug}`} share="morph" default="none">
                  <p className="mt-1 w-fit font-semibold">{c.title}</p>
                </ViewTransition>
                <p className="mt-2 text-xs text-muted">
                  {c.batch ? (
                    <>
                      {c.batch}
                      {c.teacher && <> · Teacher: {c.teacher}</>}
                    </>
                  ) : (
                    "Waiting for a batch and teacher"
                  )}
                </p>
              </Link>
            </li>
          ))}
        </ul>
        <Link href="/courses" className="mt-6 inline-block text-sm font-semibold text-brand-strong hover:underline">
          Browse more courses <span aria-hidden>→</span>
        </Link>
        </>
      )}
    </>
  );
}
