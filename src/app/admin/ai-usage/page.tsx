import type { Metadata } from "next";
import Link from "@/components/app-link";
import { and, count, desc, eq, gte, lt, sql, sum } from "drizzle-orm";
import { EmptyState, PageHeader, StatCard } from "@/components/app-shell";
import { getDb, t } from "@/db";
import { aiSpend, getAiSettings } from "@/lib/ai-budget";
import { formatUsd } from "@/lib/ai-pricing";
import { isAiConfigured } from "@/lib/ai";
import { isAiGeneration } from "@/lib/ai-mode";
import { BudgetForm, TeacherLimitForm } from "./budget-forms";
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
  doubt: "Doubt answers (students)",
  marking: "AI marking (students' answers)",
  lesson_summary: "Lesson summaries",
  explanation: "Answer explanations",
  replace_question: "Replace a question",
};

/** A spend bar: green until 75%, then amber, coral at 90%. */
function SpendBar({ label, spent, budget }: { label: string; spent: number; budget: number }) {
  const pct = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 100;
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-muted">
          {formatUsd(spent)} of {formatUsd(budget)} ({pct}%)
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${pct >= 90 ? "bg-coral" : "bg-brand"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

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
    cost: sql<number>`coalesce(sum(${U.costUsd}), 0)`,
    cached: sql<number>`coalesce(sum(case when ${U.cached} then 1 else 0 end), 0)`,
  };
  const [settings, spend, teachers, ownLimits] = await Promise.all([
    getAiSettings(db),
    aiSpend(db),
    db.select({ id: t.profiles.id, name: t.profiles.fullName }).from(t.profiles).where(eq(t.profiles.role, "teacher")).orderBy(t.profiles.fullName),
    db.select().from(t.aiTeacherLimits),
  ]);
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
  const table = (
    title: string,
    rows: { id: string | null; name?: string | null; requests: number; failed: unknown; input: unknown; output: unknown; cost: unknown; cached: unknown }[],
    nameOf: (r: { id: string | null; name?: string | null }) => string,
  ) => (
    <section className="rise-in">
      <h2 className="mb-3 font-display text-xl font-semibold">{title}</h2>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <th className="px-4 py-3 font-semibold" />
              <th className="px-4 py-3 text-right font-semibold">Requests</th>
              <th className="px-4 py-3 text-right font-semibold">From cache</th>
              <th className="px-4 py-3 text-right font-semibold">Failed</th>
              <th className="px-4 py-3 text-right font-semibold">Input tokens</th>
              <th className="px-4 py-3 text-right font-semibold">Output tokens</th>
              <th className="px-4 py-3 text-right font-semibold">Cost</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id ?? "none"} className="border-b border-line transition-colors last:border-0 hover:bg-line/20">
                <td className="px-4 py-2.5 font-medium">{nameOf(r)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{fmt(r.requests)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-muted">{fmt(n(r.cached))}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-muted">{fmt(n(r.failed))}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{fmt(n(r.input))}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{fmt(n(r.output))}</td>
                <td className="px-4 py-2.5 text-right font-medium tabular-nums">{formatUsd(n(r.cost))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );

  const used = n(overall?.input) + n(overall?.output);
  const pct = settings.monthlyTokenBudget > 0 ? Math.min(100, Math.round((used / settings.monthlyTokenBudget) * 100)) : 100;
  const requestsBy = new Map(byTeacher.map((r) => [r.id, r.requests]));
  const aiOn = isAiGeneration() && isAiConfigured();

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title="AI usage"
          description="Every Claude request, what it cost, the school's budgets and each teacher's limit. When AI can't be used, teachers still get drafts built from the question bank and course files."
        />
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

      {!aiOn ? (
        <p className="mb-6 rounded-2xl bg-line/50 px-4 py-3 text-sm">
          AI generation is off on this server{isAiGeneration() ? " (no Claude API key)" : ""}. Teachers get drafts from the question bank and course files.
        </p>
      ) : settings.creditErrorAt ? (
        <p role="alert" className="mb-6 rounded-2xl bg-coral/15 px-4 py-3 text-sm text-ink">
          <strong>The AI account is out of credits</strong> (since {settings.creditErrorAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}). Teachers are getting drafts without AI. Add credits in the Claude Console under Plans &amp; Billing; the site tries AI again within 30 minutes.
        </p>
      ) : null}

      {isCurrent && (
        <section className="rise-in mb-8 rounded-3xl border border-line bg-surface p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl font-semibold">AI budget</h2>
            <p className="text-sm text-muted tabular-nums">
              {fmt(used)} of {fmt(settings.monthlyTokenBudget)} tokens this month ({pct}%)
            </p>
          </div>
          <div className="mb-5 grid gap-4 sm:grid-cols-2">
            <SpendBar label="Spent in total" spent={spend.total} budget={settings.totalBudgetUsd} />
            <SpendBar label="Spent today (India time)" spent={spend.today} budget={settings.dailyBudgetUsd} />
          </div>
          <BudgetForm
            totalBudgetUsd={settings.totalBudgetUsd}
            dailyBudgetUsd={settings.dailyBudgetUsd}
            monthlyTokenBudget={settings.monthlyTokenBudget}
            teacherMonthlyRequests={settings.teacherMonthlyRequests}
            teacherDailyRequests={settings.teacherDailyRequests}
          />
          <p className="mt-3 text-xs text-muted">
            Costs are worked out from Claude&apos;s price list for each request. Before each request the site checks its worst-case cost against these budgets; when a budget would be passed, AI stops and teachers get drafts without AI. Keep the total budget below the credits bought (e.g. {formatUsd(4)} of {formatUsd(5)}) as a buffer.
          </p>
        </section>
      )}

      {isCurrent && teachers.length > 0 && (
        <section className="rise-in mb-8">
          <h2 className="mb-3 font-display text-xl font-semibold">Teacher limits</h2>
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                  <th className="px-4 py-3 font-semibold">Teacher</th>
                  <th className="px-4 py-3 text-right font-semibold">Requests this month</th>
                  <th className="px-4 py-3 text-right font-semibold">Monthly limit</th>
                </tr>
              </thead>
              <tbody>
                {teachers.map((tc) => {
                  const own = ownLimits.find((l) => l.teacherId === tc.id)?.monthlyRequests ?? null;
                  return (
                    <tr key={tc.id} className="border-b border-line transition-colors last:border-0 hover:bg-line/20">
                      <td className="px-4 py-2.5 font-medium">{tc.name || "Unnamed teacher"}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {fmt(requestsBy.get(tc.id) ?? 0)} of {fmt(own ?? settings.teacherMonthlyRequests)}
                      </td>
                      <td className="px-4 py-2.5">
                        <TeacherLimitForm teacherId={tc.id} teacherName={tc.name || "this teacher"} own={own} fallback={settings.teacherMonthlyRequests} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="mb-8 grid gap-3 sm:grid-cols-3">
        <StatCard index={0} label="Requests" value={fmt(overall?.requests ?? 0)} note={n(overall?.failed) ? `${fmt(n(overall?.failed))} failed` : "None failed"} />
        <StatCard index={1} label="Cost" value={formatUsd(n(overall?.cost))} note={n(overall?.cached) ? `${fmt(n(overall?.cached))} answered from the cache, free` : undefined} />
        <StatCard index={2} label="Tokens" value={fmt(n(overall?.input) + n(overall?.output))} note={`${fmt(n(overall?.input))} in, ${fmt(n(overall?.output))} out`} />
      </div>

      {!overall?.requests ? (
        <EmptyState title="No AI requests this month" body="Usage appears here as teachers use AI tools and students get AI answers and marks." />
      ) : (
        <div className="space-y-8">
          {table("By course", byCourse, (r) => r.name || "Deleted course")}
          {table("By teacher", byTeacher, (r) => (r.id ? r.name || "Unnamed teacher" : "Students' doubts (no teacher)"))}
          {table("By tool", byTool, (r) => TOOL_LABEL[r.id ?? ""] ?? r.id ?? "")}
        </div>
      )}
    </>
  );
}
