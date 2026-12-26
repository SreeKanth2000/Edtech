"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { requireRole } from "@/lib/auth";

type Result = { ok: true; message: string } | { ok: false; error: string };

const whole = (v: FormDataEntryValue | null, max: number) => {
  const n = Number(String(v ?? "").replace(/[,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 && n <= max ? Math.floor(n) : null;
};

const dollars = (v: FormDataEntryValue | null, max: number) => {
  const n = Number(String(v ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100) / 100 : null;
};

/** The school's AI budgets (dollars in total and per day, tokens per month) and the default request limits per teacher. */
export async function saveAiBudget(_: Result | null, form: FormData): Promise<Result> {
  try {
    const admin = await requireRole("admin");
    const tokens = whole(form.get("monthlyTokenBudget"), 1_000_000_000);
    const month = whole(form.get("teacherMonthlyRequests"), 100_000);
    const day = whole(form.get("teacherDailyRequests"), 10_000);
    const total = dollars(form.get("totalBudgetUsd"), 100_000);
    const daily = dollars(form.get("dailyBudgetUsd"), 10_000);
    if (total === null || daily === null) return { ok: false, error: "Enter the budgets in dollars, e.g. 4 or 0.50 (0 turns AI off)." };
    if (tokens === null || month === null || day === null) return { ok: false, error: "Enter whole numbers (0 turns AI off)." };
    const values = {
      totalBudgetUsd: total,
      dailyBudgetUsd: daily,
      monthlyTokenBudget: tokens,
      teacherMonthlyRequests: month,
      teacherDailyRequests: day,
      updatedBy: admin.id,
      updatedAt: new Date(),
    };
    await getDb().insert(t.aiSettings).values({ id: "default", ...values }).onConflictDoUpdate({ target: t.aiSettings.id, set: values });
    revalidatePath("/admin/ai-usage");
    return { ok: true, message: "AI budget saved." };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Couldn't save the AI budget. Please try again." };
  }
}

/** A teacher's own monthly request limit; an empty value goes back to the default. */
export async function saveTeacherAiLimit(_: Result | null, form: FormData): Promise<Result> {
  try {
    await requireRole("admin");
    const db = getDb();
    const teacherId = String(form.get("teacherId") ?? "");
    const teacher = await db.select({ role: t.profiles.role }).from(t.profiles).where(eq(t.profiles.id, teacherId)).get();
    if (!teacher || teacher.role !== "teacher") return { ok: false, error: "Choose a teacher." };
    const raw = String(form.get("monthlyRequests") ?? "").trim();
    if (raw === "") {
      await db.delete(t.aiTeacherLimits).where(eq(t.aiTeacherLimits.teacherId, teacherId));
    } else {
      const n = whole(raw, 100_000);
      if (n === null) return { ok: false, error: "Enter a whole number, or leave it empty for the default." };
      await db
        .insert(t.aiTeacherLimits)
        .values({ teacherId, monthlyRequests: n })
        .onConflictDoUpdate({ target: t.aiTeacherLimits.teacherId, set: { monthlyRequests: n, updatedAt: new Date() } });
    }
    revalidatePath("/admin/ai-usage");
    return { ok: true, message: "Saved." };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Couldn't save the limit. Please try again." };
  }
}
