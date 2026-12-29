import type { Metadata } from "next";
import Link from "@/components/app-link";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { reviewsForAdmin } from "@/lib/data/reviews";
import { When } from "@/components/when";
import { DecideButtons } from "./decide-buttons";
import { testimonialsForAdmin } from "@/lib/data/testimonials";
import { getMenu } from "@/lib/programmes";
import { TestimonialForm, TestimonialItem } from "./testimonial-form";

export const metadata: Metadata = { title: "Reviews" };

const TABS = [
  { key: "pending", label: "Waiting" },
  { key: "approved", label: "On the website" },
  { key: "rejected", label: "Rejected" },
  { key: "past", label: "Past students" },
] as const;

/** "IB Diploma Cambridge Economics HL"-style names from the catalogue, to suggest in the form. */
async function courseSuggestions(): Promise<string[]> {
  const out = new Set<string>();
  for (const p of await getMenu()) {
    for (const s of p.subjects) {
      for (const c of s.chips) {
        const base = [p.name, s.chips.length > 1 ? c.board : null, s.name]
          .filter(Boolean)
          .join(" ");
        out.add(base);
        for (const l of c.levels) if (!/full/i.test(l)) out.add(`${base} ${l}`);
      }
    }
  }
  return [...out];
}

/** Students' course reviews. Nothing appears on the website until an admin approves it. */
export default async function AdminReviews({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const admin = await requireRole("admin");
  const asked = (await searchParams).tab;
  const tab = TABS.find((x) => x.key === asked)?.key ?? "pending";
  const actor = { id: admin.id, role: admin.role };
  if (tab === "past") {
    const [past, courses] = await Promise.all([
      testimonialsForAdmin(getDb(), actor),
      courseSuggestions(),
    ]);
    return (
      <>
        <Header tab={tab} />
        <section className="rounded-2xl border border-line bg-surface p-5 md:p-6">
          <h2 className="font-display text-lg font-semibold">
            Add a past student&apos;s testimonial
          </h2>
          <p className="mt-1 mb-5 text-sm text-muted">
            For students you taught before the website. Use their real words,
            with their permission. It shows on the homepage straight away,
            marked &ldquo;Past student&rdquo;.
          </p>
          <TestimonialForm courses={courses} />
        </section>
        <h2 className="mt-10 mb-4 font-display text-lg font-semibold">
          Past students&apos; testimonials{" "}
          <span className="text-muted tabular-nums">({past.length})</span>
        </h2>
        {past.length === 0 ? (
          <EmptyState
            title="None added yet"
            body="Testimonials you add above appear here, where you can edit, hide or delete them."
          />
        ) : (
          <ul className="space-y-4">
            {past.map((r) => (
              <li
                key={r.id}
                className="rounded-2xl border border-line bg-surface p-5"
              >
                <TestimonialItem
                  courses={courses}
                  row={{
                    id: r.id,
                    name: r.name,
                    courseLabel: r.courseLabel,
                    detail: r.detail,
                    rating: r.rating,
                    body: r.body,
                    shown: r.shown,
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }
  const rows = await reviewsForAdmin(getDb(), actor, tab);
  return (
    <>
      <Header tab={tab} />
      {rows.length === 0 ? (
        <EmptyState
          title={tab === "pending" ? "No reviews waiting" : "Nothing here yet"}
          body="New reviews from students appear under Waiting."
        />
      ) : (
        <ul className="space-y-4">
          {rows.map((r) => (
            <li
              key={r.id}
              className="rounded-2xl border border-line bg-surface p-5"
            >
              <p className="flex flex-wrap items-center gap-x-2 text-sm">
                <span className="font-semibold">{r.studentName}</span>
                <span className="text-muted">· {r.courseLabel} ·</span>
                <span className="text-muted">
                  <When date={r.createdAt} />
                </span>
              </p>
              <p
                className="mt-2 text-lg leading-none text-accent"
                aria-label={`${r.rating} out of 5 stars`}
              >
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

function Header({ tab }: { tab: (typeof TABS)[number]["key"] }) {
  return (
    <>
      <PageHeader
        title="Reviews"
        description="Students review a course after finishing it or 5 of its lessons. Approved reviews show on the homepage with the student's first name, course and rating. Add past students' testimonials under Past students."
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
    </>
  );
}
