import type { Metadata } from "next";
import Link from "@/components/app-link";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { reviewsForAdmin } from "@/lib/data/reviews";
import { When } from "@/components/when";
import { DecideButtons } from "./decide-buttons";

export const metadata: Metadata = { title: "Reviews" };

const TABS = [
  { key: "pending", label: "Waiting" },
  { key: "approved", label: "On the website" },
  { key: "rejected", label: "Rejected" },
] as const;

/** Students' course reviews. Nothing appears on the website until an admin approves it. */
export default async function AdminReviews({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const admin = await requireRole("admin");
  const asked = (await searchParams).tab;
  const tab = TABS.find((x) => x.key === asked)?.key ?? "pending";
  const rows = await reviewsForAdmin(getDb(), { id: admin.id, role: admin.role }, tab);
  return (
    <>
      <PageHeader
        title="Reviews"
        description="Students review a course after finishing it or 5 of its lessons. Approved reviews show on the homepage with the student's first name, course and rating."
      />
      <nav aria-label="Reviews" className="mb-6 flex flex-wrap gap-2">
        {TABS.map((x) => (
          <Link
            key={x.key}
            href={`/admin/reviews?tab=${x.key}`}
            aria-current={x.key === tab ? "page" : undefined}
            className="rounded-full border border-line px-4 py-1.5 text-sm font-semibold text-muted transition-[background-color,color] duration-[var(--dur-ui)] hover:bg-line aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-bg"
          >
            {x.label}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState title={tab === "pending" ? "No reviews waiting" : "Nothing here yet"} body="New reviews from students appear under Waiting." />
      ) : (
        <ul className="space-y-4">
          {rows.map((r) => (
            <li key={r.id} className="rounded-2xl border border-line bg-surface p-5">
              <p className="flex flex-wrap items-center gap-x-2 text-sm">
                <span className="font-semibold">{r.studentName}</span>
                <span className="text-muted">· {r.courseLabel} ·</span>
                <span className="text-muted">
                  <When date={r.createdAt} />
                </span>
              </p>
              <p className="mt-2 text-lg leading-none text-accent" aria-label={`${r.rating} out of 5 stars`}>
                {"★".repeat(r.rating)}
                <span className="text-line">{"★".repeat(5 - r.rating)}</span>
              </p>
              <p className="mt-2 text-sm whitespace-pre-wrap">{r.body}</p>
              <div className="mt-4">
                <DecideButtons id={r.id} status={r.status} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
