import type { Metadata } from "next";
import Link from "@/components/app-link";
import { and, count, desc, eq, gte, lt, sql, sum } from "drizzle-orm";
import { EmptyState, PageHeader, StatCard } from "@/components/app-shell";
import { getDb, t } from "@/db";
import { aiDailyLimit } from "@/lib/ai-usage";
import { requireRole } from "@/lib/auth";

export const metadata: Metadata = { title: "AI usage" };

const TOOL_LABEL: Record<string, string> = {
  ask: "Ask",
  quiz: "Quiz",
  test: "Test",
  slides: "Slides",
  flashcards: "Flashcards",
  notes: "Notes",
  lesson_plan: "Lesson plan",
};

const fmt = (n: number) => n.toLocaleString("en-IN");

/** First instant of a month in India time, as a Date. */
function monthStart(year: number, month: number) {
  return new Date(Date.UTC(year, month, 1) - 330 * 60 * 1000);
}

export default async function AiUsagePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month } = await searchParams;
  await requireRole("admin");
  const db = getDb();

  const nowIst = new Date(Date.now() + 330 * 60 * 1000);
  const m = /^(\d{4})-(\d{2})$/.exec(month ?? "");
  const year = m ? Number(m[1]) : nowIst.getUTCFullYear();
  const mon = m ? Number(m[2]) - 1 : nowIst.getUTCMonth();
  const from = monthStart(year, mon);
  const to = monthStart(mon === 11 ? year + 1 : year, (mon + 1) % 12);
  const prev = new Date(Date.UTC(year, mon - 1, 1));
  const next = new Date(Date.UTC(year, mon + 1, 1));
  const key = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  const label = new Date(Date.UTC(year, mon, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
  const isCurrent = year === nowIst.getUTCFullYear() && mon === nowIst.getUTCMonth();

  const U = t.aiUsage;
  const inMonth = and(gte(U.createdAt, from), lt(U.createdAt, to));
  const totals = {
    requests: count(),
    failed: sql<number>`coalesce(sum(case when ${U.ok} then 0 else 1 end), 0)`,
    input: sum(U.inputTokens),
    output: sum(U.outputTokens),
  };
  const [overall, byCourse, byTeacher, byTool] = await Promise.all([
    db.select(totals).from(U).where(inMonth).get(),
    db
      .select({ id: U.courseId, name: t.courses.title, ...totals })
      .from(U)
      .leftJoin(t.courses, eq(t.courses.id, U.courseId))
      .where(inMonth)
      .groupBy(U.courseId)
      .orderBy(desc(count())),
    db
      .select({ id: U.teacherId, name: t.profiles.fullName, ...totals })
      .from(U)
      .leftJoin(t.profiles, eq(t.profiles.id, U.teacherId))
      .where(inMonth)
      .groupBy(U.teacherId)
      .orderBy(desc(count())),
    db.select({ id: U.tool, ...totals }).from(U).where(inMonth).groupBy(U.tool).orderBy(desc(count())),
  ]);

  const n = (v: unknown) => Number(v ?? 0);
  const table = (title: string, rows: { id: string | null; name?: string | null; requests: number; failed: unknown; input: unknown; output: unknown }[], nameOf: (r: { id: string | null; name?: string | null }) => string) => (
    <section className="rise-in">
      <h2 className="mb-3 font-display text-xl font-semibold">{title}</h2>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <th className="px-4 py-3 font-semibold" />
              <th className="px-4 py-3 text-right font-semibold">Requests</th>
              <th className="px-4 py-3 text-right font-semibold">Failed</th>
              <th className="px-4 py-3 text-right font-semibold">Input tokens</th>
              <th className="px-4 py-3 text-right font-semibold">Output tokens</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id ?? "none"} className="border-b border-line transition-colors last:border-0 hover:bg-line/20">
                <td className="px-4 py-2.5 font-medium">{nameOf(r)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{fmt(r.requests)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-muted">{fmt(n(r.failed))}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{fmt(n(r.input))}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{fmt(n(r.output))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title="AI usage" description={`Course assistant requests and tokens. Each teacher can make ${aiDailyLimit()} requests in any 24 hours.`} />
        <nav className="mt-2 flex items-center gap-1 text-sm" aria-label="Month">
          <Link href={`/admin/ai-usage?month=${key(prev)}`} className="rounded-lg px-2 py-1 text-muted hover:bg-line hover:text-ink" aria-label="Previous month">
            ←
          </Link>
          <span className="min-w-32 text-center font-semibold">{label}</span>
          {isCurrent ? (
            <span className="px-2 py-1 text-line" aria-hidden>→</span>
          ) : (
            <Link href={`/admin/ai-usage?month=${key(next)}`} className="rounded-lg px-2 py-1 text-muted hover:bg-line hover:text-ink" aria-label="Next month">
              →
            </Link>
          )}
        </nav>
      </div>

      <div className="mb-8 grid gap-3 sm:grid-cols-3">
        <StatCard index={0} label="Requests" value={fmt(overall?.requests ?? 0)} note={n(overall?.failed) ? `${fmt(n(overall?.failed))} failed` : "None failed"} />
        <StatCard index={1} label="Input tokens" value={fmt(n(overall?.input))} />
        <StatCard index={2} label="Output tokens" value={fmt(n(overall?.output))} />
      </div>

      {!overall?.requests ? (
        <EmptyState title="No AI requests this month" body="Usage appears here as teachers use the course AI assistant." />
      ) : (
        <div className="space-y-8">
          {table("By course", byCourse, (r) => r.name || "Deleted course")}
          {table("By teacher", byTeacher, (r) => r.name || "Unnamed teacher")}
          {table("By tool", byTool, (r) => TOOL_LABEL[r.id ?? ""] ?? r.id ?? "")}
        </div>
      )}
    </>
  );
}
