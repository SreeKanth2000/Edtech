import { redirect } from "next/navigation";

export default async function OldNewAssessment({ params, searchParams }: { params: Promise<{ courseId: string }>; searchParams: Promise<{ chapter?: string }> }) {
  const [{ courseId }, { chapter }] = await Promise.all([params, searchParams]);
  redirect(`/teach/courses/${courseId}/quizzes?generate=1${chapter ? `&chapter=${encodeURIComponent(chapter)}` : ""}`);
}
