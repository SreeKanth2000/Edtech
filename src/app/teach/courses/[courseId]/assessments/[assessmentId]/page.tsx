import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnswerKey, type KeyQuestion } from "@/components/answer-key";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { QuestionList } from "./question-list";
import { StatusToggle } from "./status-toggle";

export const metadata: Metadata = { title: "Assessment" };

export default async function AssessmentEditor({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string; assessmentId: string }>;
  searchParams: Promise<{ dropped?: string }>;
}) {
  const { courseId, assessmentId } = await params;
  const { dropped } = await searchParams;
  const user = await requireRole("teacher");
  const supabase = await createClient();

  const { data: ct } = await supabase
    .from("course_teachers")
    .select("course_id")
    .eq("teacher_id", user.id)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!ct) notFound();

  const { data: a } = await supabase
    .from("assessments")
    .select("id, title, kind, status, lesson_ids, chapter:chapters(title), batch:batches(name)")
    .eq("id", assessmentId)
    .eq("course_id", courseId)
    .single();
  if (!a) notFound();

  const [{ data: questions }, { data: lessons }, { data: attempts }] = await Promise.all([
    supabase
      .from("assessment_questions")
      .select("id, position, type, difficulty, prompt, options, answer, explanation, marks, source_lesson_id")
      .eq("assessment_id", assessmentId)
      .order("position"),
    supabase.from("lessons").select("id, title").in("id", (a.lesson_ids as string[]) ?? []),
    supabase
      .from("assessment_attempts")
      .select("id, answers, score, max_score, submitted_at, student:students(profile:profiles(full_name))")
      .eq("assessment_id", assessmentId)
      .order("submitted_at", { ascending: false }),
  ]);

  const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);
  const lessonTitles = Object.fromEntries((lessons ?? []).map((l) => [l.id as string, l.title as string]));
  const qs = (questions ?? []) as (KeyQuestion & { position: number; difficulty: string; source_lesson_id: string | null })[];
  const chapter = one(a.chapter as { title: string } | { title: string }[] | null);
  const batch = one(a.batch as { name: string } | { name: string }[] | null);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title={a.title}
          description={`${a.kind === "test" ? "Test" : "Quiz"} · ${chapter?.title ?? ""} · ${batch?.name ?? "All enrolled students"}`}
        />
        <StatusToggle courseId={courseId} assessmentId={assessmentId} status={a.status as "draft" | "published"} />
      </div>

      <p className="mb-6 text-sm text-muted">
        {a.status === "draft" ? "Draft: students can't see this yet." : "Published: visible to students."} Source lessons:{" "}
        {Object.values(lessonTitles).join(", ") || "—"}.{" "}
        <Link href={`/teach/courses/${courseId}/assessments`} className="text-brand-strong hover:underline">All assessments</Link>
      </p>

      {dropped && Number(dropped) > 0 && (
        <p className="mb-6 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
          {dropped} generated question{Number(dropped) === 1 ? " was" : "s were"} left out because they couldn&apos;t be traced back to the lesson text.
        </p>
      )}

      <QuestionList courseId={courseId} assessmentId={assessmentId} questions={qs} lessonTitles={lessonTitles} />

      <section className="mt-10">
        <h2 className="mb-3 font-semibold">Results ({attempts?.length ?? 0})</h2>
        {!attempts || attempts.length === 0 ? (
          <p className="text-sm text-muted">No attempts yet.</p>
        ) : (
          <ul className="space-y-3">
            {attempts.map((t) => {
              const student = one(t.student as { profile: unknown } | { profile: unknown }[] | null);
              const profile = one(student?.profile as { full_name: string } | { full_name: string }[] | null);
              return (
                <li key={t.id}>
                  <details className="rounded-2xl border border-line bg-surface">
                    <summary className="flex cursor-pointer flex-wrap justify-between gap-2 px-5 py-4">
                      <span className="font-medium">{profile?.full_name || "Student"}</span>
                      <span className="text-sm text-muted">
                        {Number(t.score)} / {Number(t.max_score)} · {new Date(t.submitted_at).toLocaleString()}
                      </span>
                    </summary>
                    <div className="border-t border-line p-5">
                      <AnswerKey questions={qs} answers={(t.answers as Record<string, string>) ?? {}} />
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
