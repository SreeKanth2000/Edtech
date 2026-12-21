"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { t } from "@/db";
import { errorMessage, teacherForCourse } from "@/lib/teaching/access";

type Result = { ok: true } | { ok: false; error: string };

/** All three check canManageBatch (a teacher of this course) through teacherForCourse. */
export async function createBatch(courseId: string, name: string): Promise<Result> {
  try {
    const { db } = await teacherForCourse(courseId);
    const n = name.trim();
    if (!n) return { ok: false, error: "Give the batch a name." };
    if (n.length > 80) return { ok: false, error: "Keep the name under 80 characters." };
    try {
      await db.insert(t.batches).values({ courseId, name: n });
    } catch (err) {
      if (String(err).includes("UNIQUE")) return { ok: false, error: "A batch with that name already exists." };
      throw err;
    }
    revalidatePath(`/teach/courses/${courseId}/batches`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteBatch(courseId: string, batchId: string): Promise<Result> {
  try {
    const { db } = await teacherForCourse(courseId);
    await db.delete(t.batches).where(and(eq(t.batches.id, batchId), eq(t.batches.courseId, courseId)));
    revalidatePath(`/teach/courses/${courseId}/batches`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Adds or removes one enrolled student from a batch of this course. */
export async function setMember(courseId: string, batchId: string, studentId: string, member: boolean): Promise<Result> {
  try {
    const { db } = await teacherForCourse(courseId);
    const batch = await db.select({ id: t.batches.id }).from(t.batches).where(and(eq(t.batches.id, batchId), eq(t.batches.courseId, courseId))).get();
    if (!batch) return { ok: false, error: "That batch isn't part of this course." };
    if (member) {
      const enrolled = await db
        .select({ id: t.enrolments.id })
        .from(t.enrolments)
        .where(and(eq(t.enrolments.courseId, courseId), eq(t.enrolments.studentId, studentId)))
        .get();
      if (!enrolled) return { ok: false, error: "That student isn't enrolled in this course." };
      await db.insert(t.batchMembers).values({ batchId, studentId }).onConflictDoNothing();
    } else {
      await db.delete(t.batchMembers).where(and(eq(t.batchMembers.batchId, batchId), eq(t.batchMembers.studentId, studentId)));
    }
    revalidatePath(`/teach/courses/${courseId}/batches`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
