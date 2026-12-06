"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function MarkCompleteButton({
  lessonId,
  studentId,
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
      const supabase = createClient();
      if (isCompleted) {
        await supabase
          .from("lesson_progress")
          .delete()
          .eq("student_id", studentId)
          .eq("lesson_id", lessonId);
      } else {
        await supabase.from("lesson_progress").upsert({
          student_id: studentId,
          lesson_id: lessonId,
          completed: true,

        });
      }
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
