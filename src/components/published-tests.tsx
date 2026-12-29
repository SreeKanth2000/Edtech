import Link from "@/components/app-link";
import { When } from "@/components/when";
import { TEST_STATUSES, TEST_STATUS_LABEL, type PublishedTest, type TestStatus } from "@/lib/data/published-tests";

const field = "rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand";

const TONE: Record<TestStatus, string> = {
  scheduled: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  open: "bg-brand/10 text-brand-strong",
  closed: "bg-zinc-100 text-zinc-700 dark:bg-zinc-500/15 dark:text-zinc-300",
  released: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
};

/**
 * Every published quiz, test and assessment, newest first: title, type, course, batches, when it
 * was published, opens and closes, submissions and status. Filters by course (when there's more
 * than one), batch and status, sent as a GET form so a filtered list can be bookmarked.
 */
export function PublishedTests({
  rows,
  action,
  courses,
  batches,
  current,
}: {
  rows: PublishedTest[];
  /** The page the filter form submits to. */
  action: string;
  /** Course filter options; leave out on a single course's page. */
  courses?: { id: string; title: string }[];
  /** Batch filter options, with their full names. */
  batches: { id: string; name: string; courseTitle?: string }[];
  current: { course?: string; batch?: string; status?: string };
}) {
  const showCourse = Boolean(courses && courses.length > 1);
  const filtered = Boolean(current.course || current.batch || current.status);
  return (
    <section aria-labelledby="published-h" className="mt-10">
      <h2 id="published-h" className="mb-1 text-xl font-semibold">
        Published
      </h2>
      <p className="mb-4 text-sm text-muted">Everything you&apos;ve published to students, newest first. All times are India time (IST).</p>

      <form action={action} method="get" className="mb-4 flex flex-wrap items-end gap-3 text-sm">
        {showCourse && (
          <label className="space-y-1">
            <span className="block text-xs font-semibold">Course</span>
            <select name="course" defaultValue={current.course ?? ""} className={field}>
              <option value="">All my courses</option>
              {courses!.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="space-y-1">
          <span className="block text-xs font-semibold">Batch</span>
          <select name="batch" defaultValue={current.batch ?? ""} className={field}>
            <option value="">All batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="block text-xs font-semibold">Status</span>
          <select name="status" defaultValue={current.status ?? ""} className={field}>
            <option value="">Any status</option>
            {TEST_STATUSES.map((s) => (
              <option key={s} value={s}>
                {TEST_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded-xl border border-line px-4 py-2 font-semibold transition-[background-color,scale] duration-[var(--dur-ui)] hover:bg-line/30 active:scale-[0.97]">
          Filter
        </button>
        {filtered && (
          <Link href={action} className="py-2 font-semibold text-brand-strong hover:underline">
            Clear filters
          </Link>
        )}
      </form>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-6 text-sm text-muted">
          {filtered ? "Nothing published matches these filters." : "Nothing published yet. Open a draft and choose Publish to send it to one or more batches."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="border-b border-line bg-line/30 text-left">
              <tr>
                <th className="px-4 py-3 font-semibold">Title</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                {showCourse && <th className="px-4 py-3 font-semibold">Course</th>}
                <th className="px-4 py-3 font-semibold">Batches</th>
                <th className="px-4 py-3 font-semibold">Published</th>
                <th className="px-4 py-3 font-semibold">Opens</th>
                <th className="px-4 py-3 font-semibold">Closes</th>
                <th className="px-4 py-3 text-right font-semibold">Submissions</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id} className="align-top transition-colors hover:bg-line/20">
                  <td className="px-4 py-3">
                    <Link href={`/teach/courses/${r.courseId}/tests/${r.id}`} className="font-medium text-brand-strong hover:underline">
                      {r.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-muted">{r.type}</td>
                  {showCourse && (
                    <td className="px-4 py-3">
                      <Link href={`/teach/courses/${r.courseId}/tests`} className="hover:underline">
                        {r.courseTitle}
                      </Link>
                    </td>
                  )}
                  <td className="px-4 py-3 text-muted">{r.batches.length ? r.batches.map((b) => b.name).join(", ") : "All batches of this course"}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted">
                    <When date={r.publishedAt} fallback="—" />
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted">
                    <When date={r.opensAt} fallback="When published" />
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted">
                    <When date={r.closesAt} fallback="No closing time" />
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {r.submissions > 0 ? (
                      <Link href={`/teach/courses/${r.courseId}/tests/${r.id}#results`} className="font-semibold text-brand-strong hover:underline">
                        {r.submissions}
                      </Link>
                    ) : (
                      <span className="text-muted">0</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[r.status]}`}>{TEST_STATUS_LABEL[r.status]}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
