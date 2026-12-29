"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { moderateReview } from "@/lib/data/reviews";
import { bumpPublicCache } from "@/lib/public-cache";

/** Approve (publish on the website) or reject a student's review. */
export async function decideReview(reviewId: string, approve: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = await requireRole("admin");
  const db = getDb();
  const res = await moderateReview(db, { id: admin.id, role: admin.role }, reviewId, approve);
  if (res.ok) {
    // The homepage shows approved reviews; refresh the cached public pages.
    await bumpPublicCache(db);
    revalidatePath("/admin/reviews");
    revalidatePath("/");
  }
  return res;
}
