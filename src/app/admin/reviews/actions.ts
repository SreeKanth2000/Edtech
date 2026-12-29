"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireRole } from "@/lib/auth";
import { moderateReview } from "@/lib/data/reviews";
import { bumpPublicCache } from "@/lib/public-cache";
import {
  deleteTestimonial,
  saveTestimonial,
  setTestimonialShown,
  type TestimonialInput,
} from "@/lib/data/testimonials";

/** Approve (publish on the website) or reject a student's review. */
export async function decideReview(
  reviewId: string,
  approve: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = await requireRole("admin");
  const db = getDb();
  const res = await moderateReview(
    db,
    { id: admin.id, role: admin.role },
    reviewId,
    approve,
  );
  if (res.ok) {
    // The homepage shows approved reviews; refresh the cached public pages.
    await bumpPublicCache(db);
    revalidatePath("/admin/reviews");
    revalidatePath("/");
  }
  return res;
}

type TResult = { ok: true; id: string } | { ok: false; error: string };

async function afterTestimonialChange(db: ReturnType<typeof getDb>) {
  await bumpPublicCache(db);
  revalidatePath("/admin/reviews");
  revalidatePath("/");
}

/** Add (no id) or edit a past student's testimonial. */
export async function saveTestimonialAction(
  input: TestimonialInput,
  id?: string,
): Promise<TResult> {
  const admin = await requireRole("admin");
  const db = getDb();
  const res = await saveTestimonial(
    db,
    { id: admin.id, role: admin.role },
    input,
    id,
  );
  if (res.ok) await afterTestimonialChange(db);
  return res;
}

export async function setTestimonialShownAction(
  id: string,
  shown: boolean,
): Promise<TResult> {
  const admin = await requireRole("admin");
  const db = getDb();
  const res = await setTestimonialShown(
    db,
    { id: admin.id, role: admin.role },
    id,
    shown,
  );
  if (res.ok) await afterTestimonialChange(db);
  return res;
}

export async function deleteTestimonialAction(id: string): Promise<TResult> {
  const admin = await requireRole("admin");
  const db = getDb();
  const res = await deleteTestimonial(
    db,
    { id: admin.id, role: admin.role },
    id,
  );
  if (res.ok) await afterTestimonialChange(db);
  return res;
}
