import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { DoubtAttachments } from "@/components/doubt-attachments";
import { requireRole } from "@/lib/auth";
import { attachmentsFor } from "@/lib/doubt-attachments";
import { createClient } from "@/lib/supabase/server";
import { ReplyForm } from "./reply-form";

export const metadata: Metadata = { title: "Doubts" };

export default async function TeacherDoubts() {
  const user = await requireRole("teacher");
  const supabase = await createClient();

  // Doubts from this teacher's courses
  const { data: teacherCourses } = await supabase
    .from("course_teachers")
    .select("course_id")
    .eq("teacher_id", user.id);
  const courseIds = (teacherCourses ?? []).map((r) => r.course_id as string);

  if (courseIds.length === 0) {
    return (
      <>
        <PageHeader title="Doubts" />
        <EmptyState title="No courses yet" body="Doubts from your students will appear here." />
      </>
    );
  }

  const { data: doubts } = await supabase
    .from("doubts")
    .select(`
      id, question, status, created_at,
      course:courses(title),
      lesson:lessons(title),
      student:students(profile:profiles(full_name)),
      doubt_replies(id, body, created_at, author:profiles(full_name))
    `)
    .in("course_id", courseIds)
    .order("created_at", { ascending: false });

  const files = await attachmentsFor(supabase, (doubts ?? []).map((d) => d.id as string));
  const open = (doubts ?? []).filter((d) => d.status === "open");
  const answered = (doubts ?? []).filter((d) => d.status !== "open");

  const DoubtCard = ({ d }: { d: { id: string; question: string; status: string; created_at: string; course: unknown; lesson: unknown; student: unknown; doubt_replies: unknown[] } }) => {
    const course = (Array.isArray(d.course) ? d.course[0] : d.course) as { title: string } | null;
    const lesson = Array.isArray(d.lesson) ? d.lesson[0] : d.lesson;
    const student = (Array.isArray(d.student) ? d.student[0] : d.student) as { profile: { full_name: string }[] | { full_name: string } | null } | null;
    const profile = student?.profile ? (Array.isArray(student.profile) ? student.profile[0] : student.profile) : null;
    const replies = d.doubt_replies ?? [];

    return (
      <li className="rounded-2xl border border-line bg-surface p-5 space-y-3">
        <div className="flex flex-wrap justify-between gap-2">
          <div>
            <p className="text-xs text-muted">
              {(profile as { full_name: string } | null)?.full_name ?? "Student"} ·{" "}
              {course?.title ?? "Course"}
              {(lesson as { title: string } | null)?.title ? ` › ${(lesson as { title: string }).title}` : ""} ·{" "}
              {new Date(d.created_at).toLocaleDateString()}
            </p>
            <p className="mt-1 font-medium whitespace-pre-wrap">{d.question}</p>
          </div>
          <span className={`text-xs font-semibold rounded-full px-2.5 py-0.5 ${d.status === "open" ? "bg-amber-100 text-amber-700" : "bg-brand/10 text-brand-strong"}`}>
            {d.status}
          </span>
        </div>

        <DoubtAttachments files={files[d.id]} />

        {(replies as Array<{ id: string; body: string; created_at: string; author: unknown }>).map((r) => {
          const reply = r as { id: string; body: string; created_at: string; author: { full_name: string }[] | { full_name: string } | null };
          const author = reply.author ? (Array.isArray(reply.author) ? reply.author[0] : reply.author) as { full_name: string } : null;
          return (
            <div key={reply.id} className="ml-3 border-l-2 border-brand/30 pl-3">
              <p className="text-xs font-semibold text-brand-strong">{author?.full_name ?? "Teacher"}</p>
              <p className="text-sm">{reply.body}</p>
            </div>
          );
        })}

        {d.status === "open" && (
          <ReplyForm doubtId={d.id} teacherId={user.id} />
        )}
      </li>
    );
  };

  return (
    <>
      <PageHeader title="Doubts" description={`${open.length} open · ${answered.length} answered`} />

      {!doubts || doubts.length === 0 ? (
        <EmptyState title="No doubts yet" body="Students' questions will appear here." />
      ) : (
        <>
          {open.length > 0 && (
            <section className="mb-8">
              <h2 className="mb-3 font-semibold">Open ({open.length})</h2>
              <ul className="space-y-4">{open.map((d) => <DoubtCard key={d.id} d={d} />)}</ul>
            </section>
          )}
          {answered.length > 0 && (
            <section>
              <h2 className="mb-3 font-semibold text-muted">Answered ({answered.length})</h2>
              <ul className="space-y-4">{answered.map((d) => <DoubtCard key={d.id} d={d} />)}</ul>
            </section>
          )}
        </>
      )}
    </>
  );
}
