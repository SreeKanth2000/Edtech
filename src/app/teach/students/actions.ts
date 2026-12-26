"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { getDb } from "@/db";
import { createBatch, moveStudent } from "@/lib/data/batches";
import { canCreateBatch, canMoveStudentToBatch } from "@/lib/permissions";

type Result = { ok: true; name?: string } | { ok: false; error: string };

const refresh = (courseId: string) => {
  revalidatePath("/teach/students");
  revalidatePath(`/teach/courses/${courseId}`);
  revalidatePath("/teach/doubts");
  revalidatePath("/learn", "layout");
};

/** Opens the course's next batch, taught by this teacher; it becomes the batch new students join. */
export async function createMyBatch(courseId: string): Promise<Result> {
  try {
    const user = await requireRole("teacher");
    const db = getDb();
    if (!(await canCreateBatch(db, { id: user.id, role: user.role }, courseId))) return { ok: false, error: "You don't teach this course." };
    const res = await createBatch(db, courseId, user.id);
    if (!res.ok) return res;
    refresh(courseId);
    return { ok: true, name: res.name };
  } catch (err) {
    console.error("createMyBatch failed", err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

/** Moves one of this teacher's students into another of their batches in the course; open doubts follow. */
export async function moveMyStudent(courseId: string, studentId: string, batchId: string): Promise<Result> {
  try {
    const user = await requireRole("teacher");
    const db = getDb();
    if (!(await canMoveStudentToBatch(db, { id: user.id, role: user.role }, { studentId, courseId, batchId })))
      return { ok: false, error: "You can only move your own students between your own batches." };
    const res = await moveStudent(db, studentId, courseId, batchId);
    if (res.ok) refresh(courseId);
    return res;
  } catch (err) {
    console.error("moveMyStudent failed", err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
