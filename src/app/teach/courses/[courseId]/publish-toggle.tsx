"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { setCoursePublished } from "@/app/teach/actions";

export function PublishToggle({ courseId, status }: { courseId: string; status: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const isPublished = status === "published";

  const toggle = () => {
    startTransition(async () => {
      await setCoursePublished(courseId, !isPublished);
      router.refresh();
    });
  };

  return (
    <button
      onClick={toggle}
      disabled={isPending}
      className={`rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-50 ${
        isPublished
          ? "bg-line text-muted hover:bg-line/70"
          : "bg-brand text-white hover:bg-brand/90"
      }`}
    >
      {isPending ? "Saving…" : isPublished ? "Unpublish" : "Publish course"}
    </button>
  );
}
