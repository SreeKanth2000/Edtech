import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnswerKey, type KeyQuestion, type QuestionGrade } from "@/components/answer-key";
import { PageHeader } from "@/components/app-shell";
import { DoubtAttachments } from "@/components/doubt-attachments";
import { attemptFilesFor } from "@/lib/attempt-files";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { TakeForm, type PaperQuestion } from "./take-form";

export const metadata: Metadata = { title: "Assessment" };

export default async function TakeAssessmentPage({ params }: { params: Promise<{ slug: string; assessmentId: string }> }) {
  const { slug, assessmentId } = await params;
  const user = await requireRole("student");
  const supabase = await createClient();

  const { data: course } = await supabase.from("courses").select("id, title").eq("slug", slug).single();
  if (!course) notFound();

  // Visible only if published for this student (or already attempted): see RLS.
  const { data: a } = await supabase
    .from("assessments")
    .select("id, title, kind")
    .eq("id", assessmentId)
    .eq("course_id", course.id)
    .maybeSingle();
  if (!a) notFound();

  const { data: attempt } = await supabase
    .from("assessment_attempts")
    .select("id, answers, submitted_at")
    .eq("assessment_id", assessmentId)
    .eq("student_id", user.id)
    .maybeSingle();

  const back = (
    <Link href={`/learn/courses/${slug}`} className="text-sm text-brand-strong hover:underline">
      ← {course.title}
    </Link>
  );

  if (attempt) {
    // RLS returns the grade only once the teacher has published it.
    const [{ data: grade }, files] = await Promise.all([
      supabase
        .from("attempt_grades")
        .select("question_marks, final_score, final_max, teacher_comment, published_at")
        .eq("attempt_id", attempt.id)
        .maybeSingle(),
      attemptFilesFor(supabase, [attempt.id as string]),
    ]);
    const pages = files[attempt.id as string] ?? [];
    const answers = (attempt.answers as Record<string, string>) ?? {};
    const handwritten = pages.length > 0 && (
      <div className="mb-6 rounded-2xl border border-line bg-surface p-6 space-y-2">
        <h2 className="font-semibold">Your handwritten pages</h2>
        <DoubtAttachments files={pages} />
      </div>
    );

    if (!grade?.published_at) {
      // Results pending: show what they submitted, with no marks or correct answers.
      const { data: paper } = await supabase.rpc("assessment_paper", { p_assessment: assessmentId });
      const questions = (paper ?? []) as PaperQuestion[];
      return (
        <>
          <PageHeader
            title={a.title}
            description={`Submitted ${new Date(attempt.submitted_at as string).toLocaleString()}. Your teacher will release your mark and feedback.`}
          />
          <div className="mb-6">{back}</div>
          {handwritten}
          {questions.length > 0 && (
            <div className="rounded-2xl border border-line bg-surface p-6 space-y-4">
              <h2 className="font-semibold">Your answers</h2>
              {questions.map((q, i) => {
                const given = answers[q.id] ?? "";
                const shown = q.type === "short_answer" ? given : (q.options.find((o) => o.id === given)?.label ?? given);
                return (
                  <div key={q.id} className="space-y-1">
                    <p className="text-sm font-medium">{i + 1}. {q.prompt}</p>
                    <p className="text-sm whitespace-pre-wrap text-muted">{shown || "—"}</p>
                  </div>
                );
              })}
            </div>
          )}
        </>
      );
    }

    const { data: questions } = await supabase
      .from("assessment_questions")
      .select("id, type, prompt, options, answer, explanation, marks")
      .eq("assessment_id", assessmentId)
      .order("position");
    return (
      <>
        <PageHeader title={a.title} description={`Your mark: ${Number(grade.final_score)} / ${Number(grade.final_max)}`} />
        <div className="mb-6">{back}</div>
        {grade.teacher_comment && (
          <div className="mb-6 rounded-2xl border border-line bg-surface p-6">
            <h2 className="mb-2 font-semibold">Teacher&apos;s comment</h2>
            <p className="text-sm whitespace-pre-wrap">{grade.teacher_comment}</p>
          </div>
        )}
        {handwritten}
        <div className="rounded-2xl border border-line bg-surface p-6">
          <h2 className="mb-4 font-semibold">Answer key</h2>
          <AnswerKey
            questions={(questions ?? []) as KeyQuestion[]}
            answers={answers}
            grades={(grade.question_marks as Record<string, QuestionGrade>) ?? {}}
          />
        </div>
      </>
    );
  }

  const { data: paper } = await supabase.rpc("assessment_paper", { p_assessment: assessmentId });

  return (
    <>
      <PageHeader title={a.title} description={a.kind === "test" ? "Test: you can submit once." : "Quiz: you can submit once."} />
      <div className="mb-6">{back}</div>
      <TakeForm slug={slug} assessmentId={assessmentId} studentId={user.id} questions={(paper ?? []) as PaperQuestion[]} />
    </>
  );
}
