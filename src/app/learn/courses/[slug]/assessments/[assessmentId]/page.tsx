import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnswerKey, type KeyQuestion } from "@/components/answer-key";
import { PageHeader } from "@/components/app-shell";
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
    .select("answers, score, max_score, submitted_at")
    .eq("assessment_id", assessmentId)
    .eq("student_id", user.id)
    .maybeSingle();

  const back = (
    <Link href={`/learn/courses/${slug}`} className="text-sm text-brand-strong hover:underline">
      ← {course.title}
    </Link>
  );

  if (attempt) {
    const { data: questions } = await supabase
      .from("assessment_questions")
      .select("id, type, prompt, options, answer, explanation, marks")
      .eq("assessment_id", assessmentId)
      .order("position");
    return (
      <>
        <PageHeader title={a.title} description={`Your score: ${Number(attempt.score)} / ${Number(attempt.max_score)}`} />
        <div className="mb-6">{back}</div>
        <div className="rounded-2xl border border-line bg-surface p-6">
          <h2 className="mb-4 font-semibold">Answer key</h2>
          <AnswerKey questions={(questions ?? []) as KeyQuestion[]} answers={(attempt.answers as Record<string, string>) ?? {}} />
        </div>
      </>
    );
  }

  const { data: paper } = await supabase.rpc("assessment_paper", { p_assessment: assessmentId });

  return (
    <>
      <PageHeader title={a.title} description={a.kind === "test" ? "Test: you can submit once." : "Quiz: you can submit once."} />
      <div className="mb-6">{back}</div>
      <TakeForm slug={slug} assessmentId={assessmentId} questions={(paper ?? []) as PaperQuestion[]} />
    </>
  );
}
