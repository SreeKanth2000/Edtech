"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { setLessonComplete } from "./progress-actions";

export function MarkCompleteButton({
  lessonId,
  isCompleted,
}: {
  lessonId: string;
  studentId: string;
  isCompleted: boolean;
  courseSlug: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const toggle = () => {
    startTransition(async () => {
      await setLessonComplete(lessonId, !isCompleted);
      router.refresh();
    });
  };

  return (
    <button
      onClick={toggle}
      disabled={isPending}
      className={`rounded-xl px-5 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${
        isCompleted
          ? "bg-brand/10 text-brand-strong hover:bg-brand/20"
          : "bg-brand text-white hover:bg-brand/90"
      }`}
    >
      {isPending ? "Saving…" : isCompleted ? "✓ Completed" : "Mark as complete"}
    </button>
  );
}
