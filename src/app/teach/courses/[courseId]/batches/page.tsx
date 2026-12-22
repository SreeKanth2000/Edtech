import { redirect } from "next/navigation";

/** Batches now live on the course page (admins create them and move students). */
export default async function OldBatchesPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  redirect(`/teach/courses/${courseId}`);
}
