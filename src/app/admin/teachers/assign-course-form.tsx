"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { assignTeacher, unassignTeacher } from "@/app/admin/actions";

type Course = { id: string; title: string };

export function AssignCourseForm({ teacherId, courses }: { teacherId: string; courses: Course[] }) {
  const [courseId, setCourseId] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  if (courses.length === 0) return <span className="text-xs text-muted">All courses assigned</span>;

  const assign = () => {
    if (!courseId) return;
    startTransition(async () => {
      await assignTeacher(teacherId, courseId);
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

/**
 * One assigned course as a chip with a remove button. Removing hands the
 * teacher's batches in that course to its other teachers (or leaves them
 * waiting, and alerts the admins); unclosed doubts follow.
 */
export function AssignedCourseChip({ teacherId, course }: { teacherId: string; course: Course }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();

  const remove = () => {
    if (!window.confirm(`Remove this teacher from "${course.title}"? Their batches move to the course's other teachers.`)) return;
    setError("");
    startTransition(async () => {
      const res = await unassignTeacher(teacherId, course.id);
      if (!res.ok) return setError(res.error);
      router.refresh();
    });
  };

  return (
    <li className={`inline-flex items-center gap-1 rounded-full border border-line bg-bg py-0.5 pl-2.5 pr-1 text-xs transition-opacity ${isPending ? "opacity-50" : ""}`}>
      <span>{course.title}</span>
      <button
        type="button"
        onClick={remove}
        disabled={isPending}
        aria-label={`Remove from ${course.title}`}
        title={error || `Remove from ${course.title}`}
        className={`grid size-5 place-items-center rounded-full transition-colors hover:bg-danger/10 hover:text-danger ${error ? "text-danger" : "text-muted"}`}
      >
        ×
      </button>
    </li>
  );
}
