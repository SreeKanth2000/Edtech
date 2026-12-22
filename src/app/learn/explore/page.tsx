import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { ButtonLink } from "@/components/ui";
import { getDb, t } from "@/db";
import { requireRole } from "@/lib/auth";
import { catalogueEntry } from "@/lib/content/catalogue";
import { isFreeEnrolment } from "@/lib/enrolment-mode";
import { getCatalogue } from "@/lib/programmes";
import { ExploreCard, type ExploreCourse } from "./course-card";

export const metadata: Metadata = { title: "Browse courses" };

/** Every published course, grouped by programme, for a signed-in student to open and enrol in. */
export default async function BrowseCourses() {
  const user = await requireRole("student");
  const db = getDb();
  const C = t.courses;
  const [rows, mine, catalogue] = await Promise.all([
    db
      .select({ id: C.id, slug: C.slug, title: C.title, summary: C.summary, subject: C.subject, qualificationId: C.qualificationId, offeringId: C.offeringId })
      .from(C)
      .where(eq(C.status, "published"))
      .orderBy(desc(C.createdAt)),
    db.select({ courseId: t.enrolments.courseId }).from(t.enrolments).where(eq(t.enrolments.studentId, user.id)),
    getCatalogue(),
  ]);
  const enrolled = new Set(mine.map((m) => m.courseId));
  const offerings = new Map(catalogue.offerings.map((o) => [o.id, o]));
  const subjects = new Map(catalogue.subjects.map((s) => [s.id, s.name]));

  // Programme groups in catalogue order; courses not tied to a subject page go last.
  const groups = new Map<string, { name: string; courses: ExploreCourse[] }>();
  for (const p of [...catalogue.programmes].sort((a, b) => a.position - b.position)) groups.set(p.id, { name: p.name, courses: [] });
  const other: ExploreCourse[] = [];
  for (const c of rows) {
    const o = c.offeringId ? offerings.get(c.offeringId) : undefined;
    const label = o ? (subjects.get(o.subjectId) ?? c.subject) : (c.qualificationId ? catalogueEntry(c.qualificationId)?.shortName : undefined) ?? c.subject;
    const course = { id: c.id, slug: c.slug, title: c.title, summary: c.summary ?? "", label };
    const g = o ? groups.get(o.programmeId) : undefined;
    (g ? g.courses : other).push(course);
  }
  const sections = [...groups.values(), { name: "More courses", courses: other }].filter((g) => g.courses.length > 0);
  const free = isFreeEnrolment();
  let i = 0;

  return (
    <>
      <PageHeader
        title="Browse courses"
        description={free ? "Every course is free to join for now. Open one to see what's inside, then enrol." : "Open a course to see what's inside."}
      />
      {sections.length === 0 ? (
        <EmptyState
          title="No courses open yet"
          body="We're preparing the first courses. Check back soon."
          action={<ButtonLink href="/learn">Back to my dashboard</ButtonLink>}
        />
      ) : (
        <div className="space-y-10">
          {sections.map((g) => (
            <section key={g.name} aria-labelledby={`g-${g.name}`}>
              <h2 id={`g-${g.name}`} className="mb-4 text-xl font-semibold">
                {g.name}
              </h2>
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {g.courses.map((c) => (
                  <ExploreCard key={c.id} course={c} enrolled={enrolled.has(c.id)} index={i++} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
