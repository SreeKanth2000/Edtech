import { redirect } from "next/navigation";

export default async function OldAssessment({ params }: { params: Promise<{ courseId: string; assessmentId: string }> }) {
  const { courseId, assessmentId } = await params;
  redirect(`/teach/courses/${courseId}/quizzes/${assessmentId}`);
}
