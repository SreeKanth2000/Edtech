import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { CourseRail, type CourseCardData } from "./course-cards";
import { SplitHeading } from "./reveal";

const BOARD_LABEL: Record<string, string> = { CBSE: "CBSE", ICSE: "ICSE", STATE: "State board", OTHER: "Other board" };

/** Placeholders shown until the first course is published. Clearly labelled, no prices. */
const SAMPLES: CourseCardData[] = [
  { id: "s1", href: "/courses", title: "Number systems and patterns", summary: "A preview of how a course card will look.", classLabel: "Class 6", board: "CBSE", subject: "maths", sample: true },
  { id: "s2", href: "/courses", title: "Light, shadows and reflection", summary: "A preview of how a course card will look.", classLabel: "Class 7", board: "ICSE", subject: "science", sample: true },
  { id: "s3", href: "/courses", title: "Reading and writing well", summary: "A preview of how a course card will look.", classLabel: "Class 4", board: "State board", subject: "english", sample: true },
];

/** Up to 6 published courses, newest first, with a "Free preview" flag. Falls back to samples on any error. */
async function loadCourses(): Promise<CourseCardData[]> {
  try {
    const supabase = await createClient();
    const { data: courses, error } = await supabase
      .from("courses")
      .select("id, slug, title, summary, class_level, subject, board, price_paise, thumbnail_url")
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

    return courses.map((c) => ({
      id: c.id,
      href: `/courses/${c.slug}`,
      title: c.title,
      summary: c.summary,
      classLabel: `Class ${c.class_level}`,
      board: BOARD_LABEL[c.board] ?? c.board,
      subject: c.subject,
      pricePaise: c.price_paise,
      thumbnail: c.thumbnail_url,
      freePreview: withPreview.has(c.id),
    }));
  } catch {
    return SAMPLES;
  }
}

/** Featured courses (spec §7). Server-rendered so the cards are in the HTML. */
export async function FeaturedCourses() {
  const courses = await loadCourses();
  return (
    <section id="courses" className="relative z-10 scroll-mt-20 bg-bg">
      <div className="container-site section-pad">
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
