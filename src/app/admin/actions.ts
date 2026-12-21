"use server";

import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { getDb, t } from "@/db";
import { requireRole } from "@/lib/auth";
import { ROLES, type Role } from "@/db/schema";

/*
 * Admin writes the browser used to make straight to Supabase. Each checks the
 * admin role on the server first (lib/permissions: admin-only rules).
 */
type Result = { ok: true } | { ok: false; error: string };

async function run(fn: () => Promise<Result>): Promise<Result> {
  try {
    await requireRole("admin");
    return await fn();
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function createCoupon(input: {
  code: string;
  type: "percent" | "amount";
  value: string;
  maxUses: string;
  validUntil: string;
}): Promise<Result> {
  return run(async () => {
    const code = input.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return { ok: false, error: "Codes are 3–30 letters, numbers, - or _." };
    const n = Number(input.value);
    if (input.type === "percent" && !(Number.isInteger(n) && n >= 1 && n <= 100)) return { ok: false, error: "Percent off must be 1–100." };
    if (input.type === "amount" && !(n > 0)) return { ok: false, error: "Enter the amount off in rupees." };
    const maxUses = input.maxUses ? parseInt(input.maxUses, 10) : null;
    if (maxUses != null && !(maxUses > 0)) return { ok: false, error: "Max uses must be a positive number." };
    const db = getDb();
    if (await db.select({ id: t.coupons.id }).from(t.coupons).where(eq(t.coupons.code, code)).get()) return { ok: false, error: "That code already exists." };
    await db.insert(t.coupons).values({
      code,
      active: true,
      percentOff: input.type === "percent" ? n : null,
      amountOffPaise: input.type === "amount" ? Math.round(n * 100) : null,
      maxUses,
      validUntil: input.validUntil ? new Date(input.validUntil) : null,
    });
    revalidatePath("/admin/coupons");
    return { ok: true };
  });
}

export async function toggleCoupon(couponId: string, active: boolean): Promise<Result> {
  return run(async () => {
    await getDb().update(t.coupons).set({ active }).where(eq(t.coupons.id, couponId));
    revalidatePath("/admin/coupons");
    return { ok: true };
  });
}

/** Assigns a teacher to a course (admin manages course_teachers). */
export async function assignTeacher(teacherId: string, courseId: string): Promise<Result> {
  return run(async () => {
    const db = getDb();
    const teacher = await db.select({ role: t.profiles.role }).from(t.profiles).where(eq(t.profiles.id, teacherId)).get();
    if (teacher?.role !== "teacher") return { ok: false, error: "That person isn't a teacher." };
    await db.insert(t.teachers).values({ profileId: teacherId }).onConflictDoNothing();
    await db.insert(t.courseTeachers).values({ teacherId, courseId }).onConflictDoNothing();
    revalidatePath("/admin/teachers");
    return { ok: true };
  });
}

/** guard_role_change + ensure_teacher_row: only an admin changes roles; teachers get a teachers row. */
export async function setRole(userId: string, role: string): Promise<Result> {
  return run(async () => {
    if (!(ROLES as readonly string[]).includes(role)) return { ok: false, error: "Unknown role." };
    const me = await requireRole("admin");
    if (userId === me.id && role !== "admin") return { ok: false, error: "You can't remove your own admin role." };
    const db = getDb();
    await db.update(t.profiles).set({ role: role as Role }).where(eq(t.profiles.id, userId));
    if (role === "teacher") await db.insert(t.teachers).values({ profileId: userId }).onConflictDoNothing();
    revalidatePath("/admin/users");
    revalidatePath("/admin/teachers");
    return { ok: true };
  });
}

/** promote_to_teacher(email): admin makes an existing account a teacher. */
export async function promoteToTeacher(email: string): Promise<Result & { name?: string }> {
  return run(async () => {
    const db = getDb();
    const u = await db.select({ id: t.user.id }).from(t.user).where(eq(sql`lower(${t.user.email})`, email.trim().toLowerCase())).get();
    if (!u) return { ok: false, error: "No user with that email." };
    return setRole(u.id, "teacher");
  });
}

