import Link from "@/components/app-link";
import { catalogueEntry, qualificationHref } from "@/lib/content/catalogue";
import { createClient } from "@/lib/supabase/server";
import { CourseRail, type CourseCardData } from "./course-cards";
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
    const supabase = await createClient();
    const { data: courses, error } = await supabase
      .from("courses")
      .select("id, slug, title, summary, qualification_id, subject, price_paise, thumbnail_url")
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(6);
    if (error || !courses?.length) return SAMPLES;

    // Free preview lessons of published courses are readable by anyone (RLS).
    const { data: previews } = await supabase
      .from("lessons")
      .select("course_id")
      .eq("is_free_preview", true)
      .in("course_id", courses.map((c) => c.id));
    const withPreview = new Set((previews ?? []).map((p) => p.course_id as string));

    return courses.map((c) => {
      const q = c.qualification_id ? catalogueEntry(c.qualification_id) : undefined;
      return {
        id: c.id,
        href: `/courses/${c.slug}`,
        title: c.title,
        summary: c.summary,
        qualificationLabel: q?.shortName ?? c.subject,
        board: q?.boardShort ?? "",
        subject: c.qualification_id ?? c.subject,
        pricePaise: c.price_paise,
        thumbnail: c.thumbnail_url,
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
