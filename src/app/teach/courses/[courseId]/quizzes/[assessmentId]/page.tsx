import { redirect } from "next/navigation";

/** Renamed: Quizzes are now Tests/Assessments. */
export default async function OldQuiz({ params }: { params: Promise<{ courseId: string; assessmentId: string }> }) {
  const { courseId, assessmentId } = await params;
  redirect(`/teach/courses/${courseId}/tests/${assessmentId}`);
}
