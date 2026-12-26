import { redirect } from "next/navigation";
import { chatHref } from "../../chat/link";

/** Quizzes, tests and assessments are made in the course chat (with this unit picked on its map). */
export default async function OldBuilder({ params, searchParams }: { params: Promise<{ courseId: string }>; searchParams: Promise<{ chapter?: string }> }) {
  const [{ courseId }, { chapter }] = await Promise.all([params, searchParams]);
  redirect(chatHref(courseId, "test", { chapter }));
}
