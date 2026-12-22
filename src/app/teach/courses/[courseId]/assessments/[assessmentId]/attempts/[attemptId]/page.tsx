import { redirect } from "next/navigation";

export default async function OldAttempt({ params }: { params: Promise<{ courseId: string; assessmentId: string; attemptId: string }> }) {
  const { courseId, assessmentId, attemptId } = await params;
  redirect(`/teach/courses/${courseId}/quizzes/${assessmentId}/attempts/${attemptId}`);
}
