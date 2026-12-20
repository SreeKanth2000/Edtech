import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { AnswerKey, type KeyQuestion, type QuestionGrade } from "@/components/answer-key";
import { PageHeader } from "@/components/app-shell";
import { isAiConfigured } from "@/lib/ai";
import { requireRole } from "@/lib/auth";
import { PublishResults } from "./publish-results";
import { createClient } from "@/lib/supabase/server";
import { DetailsForm } from "./details-form";
import { QuestionList } from "./question-list";
import { StatusToggle } from "./status-toggle";

export const metadata: Metadata = { title: "Assessment" };

export default async function AssessmentEditor({
  params,
}: {
  params: Promise<{ courseId: string; assessmentId: string }>;
}) {
  const { courseId, assessmentId } = await params;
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
    .select("id, title, kind, status, lesson_ids, batch_id, chapter:chapters(title), batch:batches(name)")
    .eq("id", assessmentId)
    .eq("course_id", courseId)
    .single();
  if (!a) notFound();

  const [{ data: questions }, { data: lessons }, { data: attempts }, { data: batches }] = await Promise.all([
    supabase
      .from("assessment_questions")
      .select("id, position, type, difficulty, prompt, options, answer, explanation, marks, source_lesson_id")
      .eq("assessment_id", assessmentId)
      .order("position"),
    supabase.from("lessons").select("id, title").in("id", (a.lesson_ids as string[]) ?? []),
    supabase
      .from("assessment_attempts")
      .select(
        "id, answers, score, max_score, submitted_at, student:students(profile:profiles(full_name)), grade:attempt_grades(final_score, final_max, question_marks, published_at), review:attempt_ai_reviews(status)",
      )
      .eq("assessment_id", assessmentId)
      .order("submitted_at", { ascending: false }),
    supabase.from("batches").select("id, name").eq("course_id", courseId).order("name"),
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

      <DetailsForm
        courseId={courseId}
        assessmentId={assessmentId}
        initial={{ title: a.title as string, kind: a.kind as "quiz" | "test", batchId: (a.batch_id as string | null) ?? null }}
        batches={(batches ?? []) as { id: string; name: string }[]}
        attempts={attempts?.length ?? 0}
      />

      <QuestionList courseId={courseId} assessmentId={assessmentId} questions={qs} lessonTitles={lessonTitles} aiReady={isAiConfigured()} />

      <section className="mt-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Results ({attempts?.length ?? 0})</h2>
          <PublishResults
            courseId={courseId}
            assessmentId={assessmentId}
            ready={(attempts ?? []).filter((t) => {
              const g = one(t.grade as { published_at: string | null } | { published_at: string | null }[] | null);
              return g && !g.published_at;
            }).length}
          />
        </div>
        {!attempts || attempts.length === 0 ? (
          <p className="text-sm text-muted">No attempts yet.</p>
        ) : (
          <ul className="space-y-3">
            {attempts.map((t) => {
              const student = one(t.student as { profile: unknown } | { profile: unknown }[] | null);
              const profile = one(student?.profile as { full_name: string } | { full_name: string }[] | null);
              type Grade = { final_score: number; final_max: number; question_marks: Record<string, QuestionGrade>; published_at: string | null };
              const grade = one(t.grade as Grade | Grade[] | null);
              const review = one(t.review as { status: string } | { status: string }[] | null);
              const state = grade
                ? `${grade.published_at ? "Published" : "Marked, not published"}: ${Number(grade.final_score)} / ${Number(grade.final_max)}`
                : review?.status === "done"
                  ? "AI reviewed · needs your marks"
                  : review?.status === "running" || review?.status === "pending"
                    ? "AI reviewing…"
                    : "Needs marking";
              return (
                <li key={t.id}>
                  <details className="rounded-2xl border border-line bg-surface">
                    <summary className="flex cursor-pointer flex-wrap justify-between gap-2 px-5 py-4">
                      <span className="font-medium">{profile?.full_name || "Student"}</span>
                      <span className="text-sm text-muted">
                        {state} · {new Date(t.submitted_at).toLocaleString()}
                      </span>
                    </summary>
                    <div className="border-t border-line p-5 space-y-4">
                      <Link
                        href={`/teach/courses/${courseId}/assessments/${assessmentId}/attempts/${t.id}`}
                        className="inline-block rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand/90 transition"
                      >
                        {grade ? "Change marks" : "Mark this attempt"}
                      </Link>
                      <AnswerKey
                        questions={qs}
                        answers={(t.answers as Record<string, string>) ?? {}}
                        grades={grade ? (grade.question_marks ?? {}) : undefined}
                      />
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
