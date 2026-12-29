"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { saveReview, type ReviewInput } from "@/lib/data/reviews";

/** The student's review of a course; it goes to an admin before anyone else sees it. */
export async function submitReview(input: ReviewInput): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireRole("student");
  const res = await saveReview(getDb(), { id: user.id, role: user.role }, input);
  if (res.ok) revalidatePath("/learn");
  return res;
}
