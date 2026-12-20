import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CourseDetailsForm, CourseStatusButton } from "./course-forms";

export const metadata: Metadata = { title: "Edit course" };

const one = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));

export default async function AdminCourseEdit({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  await requireRole("admin");
  const supabase = await createClient();

  const { data: course } = await supabase
    .from("courses")
    .select("id, slug, title, summary, description, qualification_id, price_paise, status")
    .eq("id", courseId)
    .maybeSingle();
  if (!course) notFound();

  const [{ data: chapters }, { data: teacherRows }, { count: enrolled }] = await Promise.all([
    supabase
      .from("chapters")
      .select("id, title, position, lessons(id, title, position)")
      .eq("course_id", courseId)
      .order("position")
      .order("position", { referencedTable: "lessons" }),
    supabase.from("course_teachers").select("teacher:teachers(profile:profiles(full_name))").eq("course_id", courseId),
    supabase.from("enrolments").select("id", { count: "exact", head: true }).eq("course_id", courseId),
  ]);

  const teachers = (teacherRows ?? [])
    .map((r) => one(one(r.teacher as { profile: unknown } | { profile: unknown }[] | null)?.profile as { full_name: string } | { full_name: string }[] | null)?.full_name)
    .filter((n): n is string => Boolean(n?.trim()));
  const sections = (chapters ?? []) as { id: string; title: string; lessons: { id: string; title: string }[] | null }[];
  const lessonCount = sections.reduce((n, s) => n + (s.lessons?.length ?? 0), 0);
  const published = course.status === "published";

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href="/admin/courses" className="hover:text-ink">← All courses</Link>
      </nav>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title={course.title as string}
          description={`${published ? "Published: students can see it" : `${course.status === "draft" ? "Draft" : course.status}: students can't see it yet`} · ${enrolled ?? 0} enrolled`}
        />
        <CourseStatusButton courseId={courseId} status={course.status as string} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="rounded-2xl border border-line bg-surface p-6">
          <h2 className="mb-4 font-semibold">Course details</h2>
          <CourseDetailsForm
            courseId={courseId}
            details={{
              title: (course.title as string) ?? "",
              summary: (course.summary as string) ?? "",
              description: (course.description as string) ?? "",
              qualificationId: (course.qualification_id as string | null) ?? "",
              priceRupees: Number(course.price_paise) > 0 ? String(Number(course.price_paise) / 100) : "",
            }}
          />
        </section>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-line bg-surface p-6 space-y-2">
            <h2 className="font-semibold">Teachers</h2>
            {teachers.length > 0 ? (
              <p className="text-sm">{teachers.join(", ")}</p>
            ) : (
              <p className="text-sm text-muted">No teacher assigned yet.</p>
            )}
            <Link href="/admin/teachers" className="text-sm font-semibold text-brand-strong hover:underline">
              Assign teachers →
            </Link>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-6 space-y-3">
            <h2 className="font-semibold">
              Content <span className="text-xs font-normal text-muted">· {sections.length} sections · {lessonCount} lessons</span>
            </h2>
            {sections.length === 0 ? (
              <p className="text-sm text-muted">No sections yet. The course&apos;s teachers add sections and lessons from their Course builder.</p>
            ) : (
              <ol className="space-y-1 text-sm">
                {sections.map((s, i) => (
                  <li key={s.id}>
                    {i + 1}. {s.title} <span className="text-xs text-muted">({s.lessons?.length ?? 0})</span>
                  </li>
                ))}
              </ol>
            )}
            {published && (
              <Link href={`/learn/explore/${course.slug}`} className="block text-sm text-muted">
                Students see it at /learn/explore/{course.slug as string}
              </Link>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
