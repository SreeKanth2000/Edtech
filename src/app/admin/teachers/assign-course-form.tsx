"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Course = { id: string; title: string };

export function AssignCourseForm({ teacherId, courses }: { teacherId: string; courses: Course[] }) {
  const [courseId, setCourseId] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  if (courses.length === 0) return <span className="text-xs text-muted">All courses assigned</span>;

  const assign = () => {
    if (!courseId) return;
    startTransition(async () => {
      const supabase = createClient();
      await supabase.from("course_teachers").insert({ teacher_id: teacherId, course_id: courseId });
      setCourseId("");
      router.refresh();
    });
  };

  return (
    <div className="flex gap-2 items-center">
      <select
        value={courseId}
        onChange={(e) => setCourseId(e.target.value)}
        className="rounded-xl border border-line bg-bg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-brand"
      >
        <option value="">Assign course…</option>
        {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
      </select>
      <button
        onClick={assign}
        disabled={!courseId || isPending}
        className="rounded-xl bg-brand px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
      >
        {isPending ? "…" : "Assign"}
      </button>
    </div>
  );
}
