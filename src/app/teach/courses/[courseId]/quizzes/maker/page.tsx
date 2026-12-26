import { redirect } from "next/navigation";

/** Quizzes, tests and assessments are built from the Quizzes page's generator. */
export default async function OldBuilder({ params, searchParams }: { params: Promise<{ courseId: string }>; searchParams: Promise<{ chapter?: string }> }) {
  const [{ courseId }, { chapter }] = await Promise.all([params, searchParams]);
  redirect(`/teach/courses/${courseId}/quizzes?generate=1${chapter ? `&chapter=${encodeURIComponent(chapter)}` : ""}`);
}
