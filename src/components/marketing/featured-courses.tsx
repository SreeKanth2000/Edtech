import Link from "@/components/app-link";
import { catalogueEntry, qualificationHref } from "@/lib/content/catalogue";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb, t } from "@/db";
import { CourseRail, type CourseCardData } from "./course-cards";
import { isFreeEnrolment } from "@/lib/enrolment-mode";
import { SplitHeading } from "./reveal";

/** Placeholders shown until the first course is published. Clearly labelled, no prices. */
const SAMPLES: CourseCardData[] = [
  sample("s1", "cie-igcse-0455", "Markets, demand and supply"),
  sample("s2", "cie-al-9708", "Price elasticity of demand"),
  sample("s3", "ib-dp-econ", "Introduction to economics"),
];

function sample(id: string, qualification: string, title: string): CourseCardData {
  const q = catalogueEntry(qualification);
  return {
    id,
    href: qualificationHref(qualification),
    title,
    summary: "A preview of how a course card will look.",
    qualificationLabel: q?.shortName ?? "",
    board: q?.boardShort ?? "",
    subject: qualification,
    sample: true,
  };
}

/** Up to 6 published courses, newest first, with a "Free preview" flag. Falls back to samples on any error. */
async function loadCourses(): Promise<CourseCardData[]> {
  try {
    const db = await getDb();
    const courses = await db
      .select({
        id: t.courses.id,
        slug: t.courses.slug,
        title: t.courses.title,
        summary: t.courses.summary,
        qualificationId: t.courses.qualificationId,
        subject: t.courses.subject,
        pricePaise: t.courses.pricePaise,
        thumbnailUrl: t.courses.thumbnailUrl,
      })
      .from(t.courses)
      .where(eq(t.courses.status, "published"))
      .orderBy(desc(t.courses.createdAt))
      .limit(6);
    if (!courses.length) return SAMPLES;

    // Free preview lessons of published courses are public.
    const previews = await db
      .selectDistinct({ courseId: t.lessons.courseId })
      .from(t.lessons)
      .where(and(eq(t.lessons.isFreePreview, true), inArray(t.lessons.courseId, courses.map((c) => c.id))));
    const withPreview = new Set(previews.map((p) => p.courseId));

    return courses.map((c) => {
      const q = c.qualificationId ? catalogueEntry(c.qualificationId) : undefined;
      return {
        id: c.id,
        href: `/courses/${c.slug}`,
        title: c.title,
        summary: c.summary,
        qualificationLabel: q?.shortName ?? c.subject,
        board: q?.boardShort ?? "",
        subject: c.qualificationId ?? c.subject,
        pricePaise: isFreeEnrolment() ? 0 : c.pricePaise,
        thumbnail: c.thumbnailUrl,
        freePreview: withPreview.has(c.id),
      };
    });
  } catch {
    return SAMPLES;
  }
}

/** Featured courses (spec §7). Server-rendered so the cards are in the HTML. */
export async function FeaturedCourses() {
  const courses = await loadCourses();
  return (
    <section id="courses" className="relative z-10 scroll-mt-20 bg-bg">
      <div className="container-site section-pad-compact">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SplitHeading text="Start with a *f*avourite." className="font-display text-h2 font-semibold tracking-tight text-ink" />
          <Link href="/courses" className="link-draw font-display text-lg font-semibold text-brand-strong">
            See all courses <span aria-hidden>→</span>
          </Link>
        </div>
        <CourseRail courses={courses} />
      </div>
    </section>
  );
}
