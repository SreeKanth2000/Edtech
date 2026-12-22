import { redirect } from "next/navigation";

/** Assessments are now part of Quizzes (types: quiz, test, assessment). */
export default async function OldAssessments({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  redirect(`/teach/courses/${courseId}/quizzes`);
}
