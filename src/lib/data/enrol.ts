import "server-only";
import { and, eq, isNull, or } from "drizzle-orm";
import { t, type Db } from "@/db";
import type { Level } from "@/lib/programmes";
import { offeringBase, placeStudent } from "./batches";

/*
 * Free enrolment (FREE_ENROLMENT=true): a student can join any course, also
 * one still being prepared (draft or in review). They're placed in the
 * course's current batch, which gives them its teacher.
 */

/**
 * Enrols a student in a course for free (source "free") and places them in a
 * batch. Enrolling again is harmless, and an expired enrolment is renewed.
 * Returns the course, or null when there's no such course.
 */
export async function enrolFree(db: Db, studentId: string, courseId: string) {
  const course = await db
    .select({ id: t.courses.id, slug: t.courses.slug, title: t.courses.title })
    .from(t.courses)
    .where(eq(t.courses.id, courseId))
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

/**
 * The course behind a subject page. Published courses come first, then ones
 * still being prepared; within each, exactly this level, else one for the
 * whole offering. Null when the subject page has no course at all.
 */
export async function courseForOffering(db: Db, offeringId: string, level: string | null) {
  const C = t.courses;
  const pick = async (status: SQLWhere) =>
    (level ? await db.select({ id: C.id, slug: C.slug }).from(C).where(and(eq(C.offeringId, offeringId), status, eq(C.level, level))).get() : undefined) ??
    (await db.select({ id: C.id, slug: C.slug }).from(C).where(and(eq(C.offeringId, offeringId), status, or(isNull(C.level), eq(C.level, level ?? "")))).get());
  return (
    (await pick(eq(C.status, "published"))) ??
    (await pick(or(eq(C.status, "draft"), eq(C.status, "review")))) ??
    (await pick(undefined)) ??
    null
  );
}
type SQLWhere = Parameters<typeof and>[0];

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-").slice(0, 70).replace(/-+$/, "") || "course";

/**
 * The course behind a subject page, made as a draft when there isn't one yet,
 * so a student can always enrol. Named from the subject page, with its code:
 * "IGCSE Cambridge Economics (0455)", "IB Economics HL".
 */
export async function courseForOfferingOrDraft(db: Db, offeringId: string, level: string | null) {
  const found = await courseForOffering(db, offeringId, level);
  if (found) return found;
  const o = await db
    .select({ code: t.offerings.code, levels: t.offerings.levels, subject: t.subjects.name })
    .from(t.offerings)
    .innerJoin(t.subjects, eq(t.subjects.id, t.offerings.subjectId))
    .where(eq(t.offerings.id, offeringId))
    .get();
  if (!o) return null;
  const levels = (o.levels ?? []) as Level[];
  const lv = levels.length > 1 ? levels.find((l) => l.key === level) ?? null : null;
  const base = await offeringBase(db, offeringId, lv?.key ?? null);
  const code = lv?.code ?? o.code;
  const title = code ? `${base} (${code})` : base;
  let slug = slugify(base);
  for (let n = 2; await db.select({ id: t.courses.id }).from(t.courses).where(eq(t.courses.slug, slug)).get(); n++) slug = `${slugify(base)}-${n}`;
  const created = await db
    .insert(t.courses)
    .values({ slug, title, subject: o.subject, offeringId, level: lv?.key ?? null, status: "draft" })
    .onConflictDoNothing()
    .returning({ id: t.courses.id, slug: t.courses.slug })
    .get();
  return created ?? (await courseForOffering(db, offeringId, level));
}
