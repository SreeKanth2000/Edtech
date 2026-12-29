import { ViewTransition } from "react";
import Link from "@/components/app-link";

export type ExploreCourse = { id: string; slug: string; title: string; summary: string; label: string };

/** A published course in the student's dashboard: opens its details page, where they enrol. */
export function ExploreCard({ course, enrolled, index }: { course: ExploreCourse; enrolled: boolean; index: number }) {
  return (
    <li className="rise-in" style={{ "--i": index } as React.CSSProperties}>
      <Link
        href={`/learn/explore/${course.slug}`}
        data-cursor-label="View"
        className="lift group flex h-full flex-col rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-brand-strong/40"
      >
        <p className="flex items-center justify-between gap-2 text-xs font-semibold text-brand-strong">
          {course.label}
          {enrolled && <span className="rounded-full bg-brand/10 px-2 py-0.5 text-brand-strong">Enrolled</span>}
        </p>
        <ViewTransition name={`explore-${course.slug}`} share="morph" default="none">
          <p className="mt-1 w-fit font-semibold">{course.title}</p>
        </ViewTransition>
        {course.summary && <p className="mt-2 line-clamp-3 text-sm text-muted">{course.summary}</p>}
        <span className="mt-auto pt-4 text-sm font-semibold text-brand-strong">
          {enrolled ? "Open course" : "View and enrol"}{" "}
          <span aria-hidden className="inline-block transition-transform duration-[var(--dur-ui)] group-hover:translate-x-1">
            →
          </span>
        </span>
      </Link>
    </li>
  );
}
