import { redirect } from "next/navigation";

/** Renamed: Quizzes are now Tests/Assessments. */
export default async function OldAttempt({ params }: { params: Promise<{ courseId: string; assessmentId: string; attemptId: string }> }) {
  const { courseId, assessmentId, attemptId } = await params;
  redirect(`/teach/courses/${courseId}/tests/${assessmentId}/attempts/${attemptId}`);
}
