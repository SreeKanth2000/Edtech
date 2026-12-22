import "server-only";
import { and, eq, isNull, or } from "drizzle-orm";
import { t, type Db } from "@/db";
import { placeStudent } from "./batches";

/**
 * Enrols a student in a published course for free (source "free") and places
 * them in a batch, which gives them a teacher. Enrolling again is harmless,
 * and an expired enrolment is renewed. Returns the course, or null when it
 * isn't published.
 */
export async function enrolFree(db: Db, studentId: string, courseId: string) {
  const course = await db
    .select({ id: t.courses.id, slug: t.courses.slug, title: t.courses.title })
    .from(t.courses)
    .where(and(eq(t.courses.id, courseId), eq(t.courses.status, "published")))
    .get();
  if (!course) return null;
  await db.insert(t.students).values({ profileId: studentId }).onConflictDoNothing();
  await db
    .insert(t.enrolments)
    .values({ studentId, courseId, source: "free" })
    .onConflictDoUpdate({ target: [t.enrolments.studentId, t.enrolments.courseId], set: { expiresAt: null } });
  await placeStudent(db, studentId, courseId);
  return course;
}

/** The published course behind a subject page: exactly this level, else one for the whole offering. */
export async function courseForOffering(db: Db, offeringId: string, level: string | null) {
  const C = t.courses;
  const live = and(eq(C.offeringId, offeringId), eq(C.status, "published"));
  return (
    (level ? await db.select({ id: C.id, slug: C.slug }).from(C).where(and(live, eq(C.level, level))).get() : undefined) ??
    (await db.select({ id: C.id, slug: C.slug }).from(C).where(and(live, or(isNull(C.level), eq(C.level, level ?? "")))).get()) ??
    null
  );
}
