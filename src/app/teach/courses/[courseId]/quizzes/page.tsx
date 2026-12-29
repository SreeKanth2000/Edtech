import { redirect } from "next/navigation";

/** Renamed: Quizzes are now Tests/Assessments. */
export default async function OldQuizzes({ params, searchParams }: { params: Promise<{ courseId: string }>; searchParams: Promise<Record<string, string>> }) {
  const [{ courseId }, q] = await Promise.all([params, searchParams]);
  const qs = new URLSearchParams(q).toString();
  redirect(`/teach/courses/${courseId}/tests${qs ? `?${qs}` : ""}`);
}
