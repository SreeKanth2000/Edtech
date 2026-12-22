import type { Metadata } from "next";
import Link from "@/components/app-link";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { getDb } from "@/db";
import { teacherCourses } from "@/lib/data/courses";
import { teacherCourseCounts } from "@/lib/data/roster";

export const metadata: Metadata = { title: "My courses" };

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-line text-muted",
  review: "bg-amber-100 text-amber-700",
  published: "bg-brand/10 text-brand-strong",
  archived: "bg-line text-muted",
};

export default async function TeacherCourses() {
  const user = await requireRole("teacher");
  const db = getDb();
  const [courses, counts] = await Promise.all([teacherCourses(db, user.id), teacherCourseCounts(db, user.id)]);

  return (
    <>
      <PageHeader title="My courses" description="Every course you teach. Open one for its batches, students, content, tests and doubts." />
      {courses.length === 0 ? (
        <EmptyState
          title="No courses assigned"
          body="An admin will assign courses to you. They'll appear here, ready to build."
        />
      ) : (
        <ul className="space-y-3">
          {courses.map((c, i) => (
            <li key={c!.id} className="rise-in" style={{ "--i": i } as React.CSSProperties}>
              <Link
                href={`/teach/courses/${c!.id}`}
                className="lift flex items-center justify-between gap-4 rounded-2xl border border-line bg-surface px-5 py-4 transition-colors hover:border-brand-strong/40"
              >
                <div className="min-w-0">
                  <p className="font-semibold truncate">{c!.title}</p>
                  <p className="text-sm text-muted">
                    {c!.qualification_id ?? c!.subject}
                    {" · "}
                    {counts.students.get(c!.id) ?? 0} student{(counts.students.get(c!.id) ?? 0) === 1 ? "" : "s"}
                    {(counts.doubts.get(c!.id) ?? 0) > 0 && (
                      <>
                        {" · "}
                        <span className="font-medium text-amber-700">{counts.doubts.get(c!.id)} doubt{counts.doubts.get(c!.id) === 1 ? "" : "s"} waiting</span>
                      </>
                    )}
                  </p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLE[c!.status] ?? ""}`}>
                  {c!.status}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
