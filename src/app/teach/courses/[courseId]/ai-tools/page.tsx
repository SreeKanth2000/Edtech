import { redirect } from "next/navigation";

/** The old lesson-based AI tools moved into the course AI assistant. */
export default async function OldAiTools({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  redirect(`/teach/courses/${courseId}/assistant`);
}
