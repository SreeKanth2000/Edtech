import { redirect } from "next/navigation";

/** The old lesson-based AI tools are now "Generate with AI" in each course section. */
export default async function OldAiTools({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  redirect(`/teach/courses/${courseId}`);
}
