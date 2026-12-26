"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { getCurrentUser, requireRole } from "@/lib/auth";
import { courseForOfferingOrDraft, enrolFree } from "@/lib/data/enrol";
import { isFreeEnrolment } from "@/lib/enrolment-mode";

type Result = { ok: true; slug: string } | { ok: false; error: string; goTo?: string };

const PAID = "Enrolment opens with payment soon. Please check back.";
const FAILED = "We couldn't enrol you just now. Please try again.";

/** A student enrols themself in a course from the dashboard, published or still being prepared. */
export async function enrolSelf(courseId: string): Promise<Result> {
  const user = await requireRole("student");
  if (!isFreeEnrolment()) return { ok: false, error: PAID };
  try {
    const course = await enrolFree(getDb(), user.id, courseId);
    if (!course) return { ok: false, error: "We couldn't find that course. Pick one from the Courses page." };
    revalidatePath("/learn", "layout");
    return { ok: true, slug: course.slug };
  } catch (err) {
    console.error("enrolSelf failed", err);
    return { ok: false, error: FAILED };
  }
}

/**
 * Enrol from a public subject page (programme + board + subject, and level).
 * Signed-out visitors are sent to sign up and come back to finish.
 */
export async function enrolInOffering(offeringId: string, level: string): Promise<Result> {
  const back = `/learn/enrol?${new URLSearchParams({ offering: offeringId, ...(level ? { level } : {}) })}`;
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "", goTo: `/signup?next=${encodeURIComponent(back)}` };
  if (user.role !== "student") return { ok: false, error: "Enrolment is for student accounts. Sign in as a student to join." };
  if (user.consentPending) return { ok: false, error: "", goTo: "/onboarding/consent" };
  if (!isFreeEnrolment()) return { ok: false, error: PAID };
  try {
    const db = getDb();
    // Every subject page enrols: a course still being prepared, or a new draft one, is fine.
    const found = await courseForOfferingOrDraft(db, offeringId, level || null);
    if (!found) return { ok: false, error: "We couldn't find that subject. Pick one from the Courses page." };
    const course = await enrolFree(db, user.id, found.id);
    if (!course) return { ok: false, error: FAILED };
    revalidatePath("/learn", "layout");
    return { ok: true, slug: course.slug };
  } catch (err) {
    console.error("enrolInOffering failed", err);
    return { ok: false, error: FAILED };
  }
}
