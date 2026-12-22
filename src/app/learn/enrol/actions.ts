"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { requireRole } from "@/lib/auth";
import { placeStudent } from "@/lib/data/batches";

type Result = { ok: true; slug: string } | { ok: false; error: string };

/**
 * A student enrols themself in a published course. Free for now: there is no
 * checkout yet, so any signed-in student can join any published course. The
 * student joins a batch (and so a teacher) straight away. Enrolling again is
 * harmless, and an expired enrolment is renewed.
 */
export async function enrolSelf(courseId: string): Promise<Result> {
  const user = await requireRole("student");
  const db = getDb();
  const course = await db
    .select({ id: t.courses.id, slug: t.courses.slug })
    .from(t.courses)
    .where(and(eq(t.courses.id, courseId), eq(t.courses.status, "published")))
    .get();
  if (!course) return { ok: false, error: "This course isn't open for enrolment." };

  try {
    await db.insert(t.students).values({ profileId: user.id }).onConflictDoNothing();
    await db
      .insert(t.enrolments)
      .values({ studentId: user.id, courseId, source: "free" })
      .onConflictDoUpdate({ target: [t.enrolments.studentId, t.enrolments.courseId], set: { expiresAt: null } });
    await placeStudent(db, user.id, courseId);
  } catch (err) {
    console.error("enrolSelf failed", err);
    return { ok: false, error: "We couldn't enrol you just now. Please try again." };
  }

  revalidatePath("/learn", "layout");
  return { ok: true, slug: course.slug };
}
