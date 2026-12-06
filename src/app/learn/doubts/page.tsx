import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Doubts" };

export default async function DoubtsPage() {
  const user = await requireRole("student");
  const supabase = await createClient();

  const { data: doubts } = await supabase
    .from("doubts")
    .select(
      "id, question, status, created_at, lesson:lessons(id, title, courses(slug, title)), doubt_replies(id, body, created_at, profiles(full_name))"
    )
    .eq("student_id", user.id)
    .order("created_at", { ascending: false });

  return (
    <>
      <PageHeader
        title="Doubts"
        description="Questions you've asked your teachers."
      />
      {!doubts || doubts.length === 0 ? (
        <EmptyState
          title="No doubts yet"
          body="Ask a question under any lesson and it will appear here."
        />
      ) : (
        <ul className="space-y-4">
          {doubts.map((d) => {
            const lesson = Array.isArray(d.lesson) ? d.lesson[0] : d.lesson;
            const course = lesson
              ? Array.isArray((lesson as { courses: unknown }).courses)
                ? ((lesson as { courses: unknown[] }).courses[0] as { slug: string; title: string })
                : ((lesson as { courses: unknown }).courses as { slug: string; title: string } | null)
              : null;
            const replies = d.doubt_replies ?? [];

            return (
              <li key={d.id} className="rounded-2xl border border-line bg-surface p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    {course && lesson && (
                      <Link
                        href={`/learn/courses/${course.slug}/lessons/${(lesson as { id: string }).id}`}
                        className="text-xs text-brand-strong hover:underline"
                      >
                        {course.title} › {(lesson as { title: string }).title}
                      </Link>
                    )}
                    <p className="mt-1 font-medium">{d.question}</p>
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
