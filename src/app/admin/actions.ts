"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { getDb, t } from "@/db";
import { requireRole } from "@/lib/auth";
import { ROLES, type Role } from "@/db/schema";
import {
  createBatch,
  moveStudent,
  onTeacherAssigned,
  placeStudent,
  releaseTeacher,
  renameBatch,
  setBatchTeacher,
} from "@/lib/data/batches";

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

/** Assigns a teacher to a course (a teacher can teach any number of courses). */
export async function assignTeacher(teacherId: string, courseId: string): Promise<Result> {
  return run(async () => {
    const db = getDb();
    const teacher = await db.select({ role: t.profiles.role }).from(t.profiles).where(eq(t.profiles.id, teacherId)).get();
    if (teacher?.role !== "teacher") return { ok: false, error: "That person isn't a teacher." };
    await db.insert(t.teachers).values({ profileId: teacherId }).onConflictDoNothing();
    await db.insert(t.courseTeachers).values({ teacherId, courseId }).onConflictDoNothing();
    // Batches without a teacher become theirs, and students waiting for a batch are placed.
    await onTeacherAssigned(db, courseId, teacherId);
    revalidatePath("/admin/teachers");
    revalidatePath(`/admin/courses/${courseId}`);
    revalidatePath("/admin");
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
    const before = await db.select({ role: t.profiles.role }).from(t.profiles).where(eq(t.profiles.id, userId)).get();
    await db.update(t.profiles).set({ role: role as Role }).where(eq(t.profiles.id, userId));
    if (role === "teacher") await db.insert(t.teachers).values({ profileId: userId }).onConflictDoNothing();
    // Someone who stops teaching leaves their courses; their students move to the other teachers (or wait).
    if (before?.role === "teacher" && role !== "teacher") await releaseTeacher(db, userId);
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


/**
 * Enrols a student (found by email) in a course, e.g. after an offline payment,
 * and assigns them a teacher of that course.
 */
export async function enrolStudent(courseId: string, email: string): Promise<Result & { waiting?: boolean }> {
  return run(async () => {
    const db = getDb();
    const course = await db.select({ id: t.courses.id }).from(t.courses).where(eq(t.courses.id, courseId)).get();
    if (!course) return { ok: false, error: "Course not found." };
    const u = await db
      .select({ id: t.user.id, role: t.profiles.role })
      .from(t.user)
      .innerJoin(t.profiles, eq(t.profiles.id, t.user.id))
      .where(eq(sql`lower(${t.user.email})`, email.trim().toLowerCase()))
      .get();
    if (!u) return { ok: false, error: "No account with that email. Ask the student to sign up first." };
    if (u.role !== "student") return { ok: false, error: "That account isn't a student." };
    await db.insert(t.students).values({ profileId: u.id }).onConflictDoNothing();
    const existing = await db
      .select({ id: t.enrolments.id })
      .from(t.enrolments)
      .where(and(eq(t.enrolments.studentId, u.id), eq(t.enrolments.courseId, courseId)))
      .get();
    if (existing) return { ok: false, error: "That student is already enrolled in this course." };
    await db.insert(t.enrolments).values({ studentId: u.id, courseId, source: "admin" });
    const teacherId = await placeStudent(db, u.id, courseId);
    revalidatePath(`/admin/courses/${courseId}`);
    revalidatePath("/admin");
    return { ok: true, waiting: !teacherId };
  });
}

/** Takes a teacher off a course; their batches there go to another teacher of the course, or wait. */
export async function unassignTeacher(teacherId: string, courseId: string): Promise<Result> {
  return run(async () => {
    await releaseTeacher(getDb(), teacherId, courseId);
    revalidateCourse(courseId);
    revalidatePath("/admin/teachers");
    return { ok: true };
  });
}

function revalidateCourse(courseId: string) {
  revalidatePath(`/admin/courses/${courseId}`);
  revalidatePath("/admin");
}

/** Moves a student to another batch of the course; their unclosed doubts follow to its teacher. */
export async function moveStudentToBatch(courseId: string, studentId: string, batchId: string): Promise<Result> {
  return run(async () => {
    const res = await moveStudent(getDb(), studentId, courseId, batchId);
    if (res.ok) revalidateCourse(courseId);
    return res;
  });
}

/** A new batch in the course, taught by one of its teachers. */
export async function addBatch(courseId: string, name: string, teacherId: string): Promise<Result> {
  return run(async () => {
    const res = await createBatch(getDb(), courseId, name, teacherId || null);
    if (!res.ok) return res;
    revalidateCourse(courseId);
    return { ok: true };
  });
}

export async function renameCourseBatch(courseId: string, batchId: string, name: string): Promise<Result> {
  return run(async () => {
    const res = await renameBatch(getDb(), batchId, name);
    if (res.ok) revalidateCourse(courseId);
    return res;
  });
}

/** Gives a batch to another of the course's teachers; its students' unclosed doubts follow. */
export async function setCourseBatchTeacher(courseId: string, batchId: string, teacherId: string): Promise<Result> {
  return run(async () => {
    const res = await setBatchTeacher(getDb(), batchId, teacherId);
    if (res.ok) revalidateCourse(courseId);
    return res;
  });
}
