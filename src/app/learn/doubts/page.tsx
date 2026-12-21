import type { Metadata } from "next";
import Link from "@/components/app-link";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { DoubtAttachments } from "@/components/doubt-attachments";
import { requireRole } from "@/lib/auth";
import { attachmentsFor } from "@/lib/doubt-attachments";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, t } from "@/db";
import { doubtsWithReplies } from "@/lib/data/doubts";
import { AskDoubtForm } from "./ask-form";

export const metadata: Metadata = { title: "Doubts" };

const one = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));

export default async function DoubtsPage() {
  const user = await requireRole("student");
  const db = getDb();

  // Only their own doubts, and the courses they're enrolled in.
  const [doubts, courseList] = await Promise.all([
    doubtsWithReplies(db, eq(t.doubts.studentId, user.id)),
    db
      .select({ id: t.courses.id, title: t.courses.title })
      .from(t.enrolments)
      .innerJoin(t.courses, eq(t.courses.id, t.enrolments.courseId))
      .where(eq(t.enrolments.studentId, user.id))
      .orderBy(desc(t.enrolments.createdAt)),
  ]);

  // Courses the student can ask about, with their lessons for the optional lesson picker.
  const lessons = courseList.length
    ? await db
        .select({ id: t.lessons.id, title: t.lessons.title, course_id: t.lessons.courseId })
        .from(t.lessons)
        .where(inArray(t.lessons.courseId, courseList.map((c) => c.id)))
        .orderBy(asc(t.lessons.position))
    : [];
  const courses = courseList.map((c) => ({
    ...c,
    lessons: lessons.filter((l) => l.course_id === c.id).map((l) => ({ id: l.id, title: l.title })),
  }));

  const files = await attachmentsFor(db, doubts.map((d) => d.id));

  return (
    <>
      <PageHeader
        title="Doubts"
        description="Questions you've asked your teachers."
      />

      <AskDoubtForm courses={courses} />

      {!doubts || doubts.length === 0 ? (
        <EmptyState
          title="No doubts yet"
          body={
            courses.length > 0
              ? "Ask a question above, or under any lesson, and it will appear here."
              : "Once you're enrolled in a course, you can ask your teachers questions here."
          }
        />
      ) : (
        <ul className="space-y-4">
          {doubts.map((d) => {
            const course = one(d.course as { slug: string; title: string } | { slug: string; title: string }[] | null);
            const lesson = one(d.lesson as { id: string; title: string } | { id: string; title: string }[] | null);
            const replies = d.doubt_replies ?? [];

            return (
              <li key={d.id} className="rounded-2xl border border-line bg-surface p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    {course && (
                      <Link
                        href={lesson ? `/learn/courses/${course.slug}/lessons/${lesson.id}` : `/learn/courses/${course.slug}`}
                        className="text-xs text-brand-strong hover:underline"
                      >
                        {course.title}
                        {lesson ? ` › ${lesson.title}` : ""}
                      </Link>
                    )}
                    <p className="mt-1 font-medium whitespace-pre-wrap">{d.question}</p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      d.status === "open"
                        ? "bg-amber-100 text-amber-700"
                        : "bg-brand/10 text-brand-strong"
                    }`}
                  >
                    {d.status}
                  </span>
                </div>
                <DoubtAttachments files={files[d.id as string]} />
                <p className="text-xs text-muted">
                  Asked {new Date(d.created_at).toLocaleDateString()}
                </p>
                {replies.length > 0 && (
                  <div className="space-y-2 border-t border-line pt-3">
                    {replies.map((r) => {
                      const reply = r as unknown as {
                        id: string;
                        body: string;
                        created_at: string;
                        profiles: { full_name: string }[] | { full_name: string } | null;
                      };
                      return (
                        <div key={reply.id} className="ml-3 border-l-2 border-brand/30 pl-3">
                          <p className="text-xs font-semibold text-brand-strong">
                            {(Array.isArray(reply.profiles) ? reply.profiles[0]?.full_name : reply.profiles?.full_name) ?? "Teacher"}
                          </p>
                          <p className="text-sm">{reply.body}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
                {replies.length === 0 && (
                  <p className="text-sm text-muted italic">No reply yet.</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
