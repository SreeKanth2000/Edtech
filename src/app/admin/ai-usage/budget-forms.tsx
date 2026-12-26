"use client";

import { useActionState } from "react";
import { saveAiBudget, saveTeacherAiLimit } from "./actions";

const input = "w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm tabular-nums focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";

function Message({ state }: { state: Awaited<ReturnType<typeof saveAiBudget>> | null }) {
  if (!state) return null;
  return (
    <p role="status" className={`text-sm ${state.ok ? "text-success" : "text-coral"}`}>
      {state.ok ? state.message : state.error}
    </p>
  );
}

export function BudgetForm({
  totalBudgetUsd,
  dailyBudgetUsd,
  monthlyTokenBudget,
  teacherMonthlyRequests,
  teacherDailyRequests,
}: {
  totalBudgetUsd: number;
  dailyBudgetUsd: number;
  monthlyTokenBudget: number;
  teacherMonthlyRequests: number;
  teacherDailyRequests: number;
}) {
  const [state, action, pending] = useActionState(saveAiBudget, null);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-3">
      <label className="block text-sm font-medium">
        Total AI budget (US$, whole school)
        <input name="totalBudgetUsd" inputMode="decimal" defaultValue={totalBudgetUsd} className={`mt-1 ${input}`} />
      </label>
      <label className="block text-sm font-medium">
        Daily AI budget (US$, India time)
        <input name="dailyBudgetUsd" inputMode="decimal" defaultValue={dailyBudgetUsd} className={`mt-1 ${input}`} />
      </label>
      <label className="block text-sm font-medium">
        Monthly token budget (whole school)
        <input name="monthlyTokenBudget" inputMode="numeric" defaultValue={monthlyTokenBudget} className={`mt-1 ${input}`} />
      </label>
      <label className="block text-sm font-medium">
        Requests per teacher per month
        <input name="teacherMonthlyRequests" inputMode="numeric" defaultValue={teacherMonthlyRequests} className={`mt-1 ${input}`} />
      </label>
      <label className="block text-sm font-medium">
        Requests per teacher in 24 hours
        <input name="teacherDailyRequests" inputMode="numeric" defaultValue={teacherDailyRequests} className={`mt-1 ${input}`} />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <button disabled={pending} className="rounded-xl bg-brand-strong px-4 py-2 text-sm font-semibold text-white transition-transform active:scale-[0.97] disabled:opacity-60">
          {pending ? "Saving…" : "Save budget"}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}

export function TeacherLimitForm({ teacherId, teacherName, own, fallback }: { teacherId: string; teacherName: string; own: number | null; fallback: number }) {
  const [state, action, pending] = useActionState(saveTeacherAiLimit, null);
  return (
    <form action={action} className="flex items-center justify-end gap-2">
      <input type="hidden" name="teacherId" value={teacherId} />
      <input
        name="monthlyRequests"
        inputMode="numeric"
        aria-label={`Monthly AI requests for ${teacherName}`}
        placeholder={`${fallback} (default)`}
        defaultValue={own ?? ""}
        className={`w-32 ${input}`}
      />
      <button disabled={pending} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-strong hover:bg-brand/10 disabled:opacity-60">
        {pending ? "…" : "Save"}
      </button>
      {state && !state.ok && <span className="text-xs text-coral">{state.error}</span>}
    </form>
  );
}
