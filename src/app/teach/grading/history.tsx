import Link from "@/components/app-link";
import { EmptyState } from "@/components/app-shell";
import { When } from "@/components/when";
import { getDb } from "@/db";
import { fromZonedInput } from "@/lib/dates";
import { gradingHistory, type HistoryRow } from "@/lib/data/grading-history";
import { viewerTimeZone } from "@/lib/viewer-tz";

export type HistorySearch = { batch?: string; item?: string; student?: string; from?: string; to?: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Unique options for a filter, sorted by label. */
function options(rows: HistoryRow[], key: (r: HistoryRow) => [string | null, string]) {
  const m = new Map<string, string>();
  for (const r of rows) {
    const [id, label] = key(r);
    if (id) m.set(id, label);
  }
  return [...m].sort((a, b) => a[1].localeCompare(b[1]));
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/**
 * The Grading queue's History tab: everything the teacher has marked and confirmed, filterable by
 * course, batch, Quiz / Test / Assessment or assignment, student and the date it was marked.
 */
export async function HistoryTab({ teacherId, search }: { teacherId: string; search: HistorySearch & { course?: string } }) {
  const db = getDb();
  const tz = await viewerTimeZone();
  const from = search.from && DAY.test(search.from) ? fromZonedInput(`${search.from}T00:00`, tz) : null;
  const to = search.to && DAY.test(search.to) ? fromZonedInput(`${search.to}T23:59`, tz) : null;
  const filters = { course: search.course, batch: search.batch, item: search.item, student: search.student, from, to };
  const active = Boolean(search.course || search.batch || search.item || search.student || from || to);

  // The filter lists come from everything the teacher has marked, so a choice never empties the others.
  const [all, rows] = await Promise.all([
    gradingHistory(db, teacherId, {}, 1000),
    active ? gradingHistory(db, teacherId, filters) : null,
  ]);
  const shown = rows ?? all.slice(0, 200);

  const courses = options(all, (r) => [r.courseId, r.courseTitle]);
  const inCourse = search.course ? all.filter((r) => r.courseId === search.course) : all;
  const batches = options(inCourse, (r) => [r.batchId, r.batchName ?? ""]);
  const items = options(inCourse, (r) => [r.itemId, `${r.itemTitle} (${r.itemType}) · ${r.courseTitle}`]);
  const students = options(
    search.batch ? inCourse.filter((r) => r.batchId === search.batch) : inCourse,
    (r) => [r.studentId, `${r.studentName}${r.batchName ? ` · ${r.batchName}` : ""}`],
  );

  const field = "h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm transition-[border-color,box-shadow] duration-[var(--dur-ui)] focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15";
  const label = "flex flex-col gap-1 text-xs font-semibold text-muted";

  return (
    <>
      <form method="get" action="/teach/grading" className="mb-6 grid gap-3 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6">
        <input type="hidden" name="tab" value="history" />
        <label className={label}>
          Course
          <select name="course" defaultValue={search.course ?? ""} className={field}>
            <option value="">All my courses</option>
            {courses.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className={label}>
          Batch
          <select name="batch" defaultValue={search.batch ?? ""} className={field}>
            <option value="">All batches</option>
            {batches.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className={`${label} lg:col-span-2`}>
          Quiz, test or assignment
          <select name="item" defaultValue={search.item ?? ""} className={field}>
            <option value="">All</option>
            {items.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className={`${label} lg:col-span-2`}>
          Student
          <select name="student" defaultValue={search.student ?? ""} className={field}>
            <option value="">All students</option>
            {students.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className={label}>
          Marked from
          <input type="date" name="from" defaultValue={search.from ?? ""} className={field} />
        </label>
        <label className={label}>
          Marked to
          <input type="date" name="to" defaultValue={search.to ?? ""} className={field} />
        </label>
        <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
          <button type="submit" className="h-10 rounded-full bg-ink px-5 text-sm font-semibold text-bg transition-[scale,opacity] duration-[var(--dur-ui)] hover:opacity-90 active:scale-[0.97]">
            Show
          </button>
          {active && (
            <Link href="/teach/grading?tab=history" className="h-10 content-center rounded-full px-4 text-sm font-semibold text-muted hover:text-ink">
              Clear filters
            </Link>
          )}
          <p className="ml-auto self-center text-xs text-muted tabular-nums">
            {shown.length} marked {shown.length === 1 ? "item" : "items"}
          </p>
        </div>
      </form>

      {shown.length === 0 ? (
        <EmptyState
          title={active ? "Nothing matches these filters" : "Nothing marked yet"}
          body={active ? "Try a wider date range or fewer filters." : "Attempts and assignments you confirm will be kept here."}
        />
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {shown.map((r) => (
            <li key={`${r.kind}-${r.id}`}>
              <Link
                href={r.href}
                className="grid gap-x-4 gap-y-1 px-5 py-4 transition-colors duration-[var(--dur-ui)] hover:bg-line/30 sm:grid-cols-[1fr_auto]"
              >
                <div className="min-w-0">
                  <p className="font-semibold">{r.studentName}</p>
                  <p className="text-xs text-muted">
                    {r.courseTitle} › {r.itemTitle} ({r.itemType}) · {r.batchName ?? "No batch yet"}
                  </p>
                  <p className="text-xs text-muted">
                    Submitted <When date={r.submittedAt} />
                    {r.markedAt && <> · marked <When date={r.markedAt} /></>}
                  </p>
                  {r.comment && <p className="mt-1 line-clamp-2 text-sm text-muted">{r.comment}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                  <p className="font-display text-lg font-semibold tabular-nums">
                    {fmt(r.score)} / {fmt(r.max)}
                  </p>
                  {r.aiScore != null && (
                    <p className={`text-xs tabular-nums ${r.overridden ? "font-semibold text-brand-strong" : "text-muted"}`}>
                      {r.overridden ? `You changed the AI mark (${fmt(r.aiScore)})` : "Same as the AI mark"}
                    </p>
                  )}
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      r.released ? "bg-success/12 text-success" : "bg-accent/20 text-ink"
                    }`}
                  >
                    {r.kind === "submission" ? "Mark and feedback sent" : r.released ? "Corrected sheet released" : "Corrected sheet not released yet"}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
