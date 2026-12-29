import "server-only";

import { desc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import * as t from "@/db/schema";
import { canManageTestimonials, type Actor } from "@/lib/permissions";

export const TESTIMONIAL_MAX_CHARS = 500;
export const TESTIMONIAL_MIN_CHARS = 10;

export type TestimonialInput = {
  name: string;
  courseLabel: string;
  detail: string;
  rating: number;
  body: string;
  consent: boolean;
};
type Result = { ok: true; id: string } | { ok: false; error: string };

const clean = (s: string) => s.trim().replace(/\s+/g, " ");

function check(
  input: TestimonialInput,
):
  | { ok: false; error: string }
  | {
      ok: true;
      values: Omit<TestimonialInput, "detail"> & { detail: string | null };
    } {
  const name = clean(input.name);
  const courseLabel = clean(input.courseLabel);
  const detail = clean(input.detail ?? "");
  const body = clean(input.body);
  const rating = Number(input.rating);
  if (!name || name.length > 40)
    return {
      ok: false,
      error: "Enter the student's first name (up to 40 characters).",
    };
  if (!courseLabel || courseLabel.length > 80)
    return {
      ok: false,
      error: "Enter what they studied, for example IB Economics HL.",
    };
  if (detail.length > 80)
    return { ok: false, error: "Keep the result or year under 80 characters." };
  if (!(rating >= 1 && rating <= 5 && Number.isInteger(rating * 2)))
    return {
      ok: false,
      error: "Choose a rating from 1 to 5 (half stars allowed).",
    };
  if (body.length < TESTIMONIAL_MIN_CHARS)
    return {
      ok: false,
      error: `Write at least ${TESTIMONIAL_MIN_CHARS} characters.`,
    };
  if (body.length > TESTIMONIAL_MAX_CHARS)
    return {
      ok: false,
      error: `Keep it under ${TESTIMONIAL_MAX_CHARS} characters.`,
    };
  if (!input.consent)
    return {
      ok: false,
      error:
        "Tick that the student agreed to have their words shown on the website.",
    };
  return {
    ok: true,
    values: {
      name,
      courseLabel,
      detail: detail || null,
      rating,
      body,
      consent: true,
    },
  };
}

/** Adds a past student's testimonial, or updates one when id is given. */
export async function saveTestimonial(
  db: Db,
  actor: Actor,
  input: TestimonialInput,
  id?: string,
): Promise<Result> {
  if (!canManageTestimonials(actor))
    return { ok: false, error: "Only admins can add testimonials." };
  const c = check(input);
  if (!c.ok) return c;
  if (id) {
    const done = await db
      .update(t.testimonials)
      .set({ ...c.values, updatedAt: new Date() })
      .where(eq(t.testimonials.id, id))
      .returning({ id: t.testimonials.id });
    return done.length
      ? { ok: true, id }
      : { ok: false, error: "That testimonial no longer exists." };
  }
  const [row] = await db
    .insert(t.testimonials)
    .values({ ...c.values, createdBy: actor!.id })
    .returning({ id: t.testimonials.id });
  return { ok: true, id: row.id };
}

/** Shows or hides a testimonial on the website without deleting it. */
export async function setTestimonialShown(
  db: Db,
  actor: Actor,
  id: string,
  shown: boolean,
): Promise<Result> {
  if (!canManageTestimonials(actor))
    return { ok: false, error: "Only admins can change testimonials." };
  const done = await db
    .update(t.testimonials)
    .set({ shown, updatedAt: new Date() })
    .where(eq(t.testimonials.id, id))
    .returning({ id: t.testimonials.id });
  return done.length
    ? { ok: true, id }
    : { ok: false, error: "That testimonial no longer exists." };
}

export async function deleteTestimonial(
  db: Db,
  actor: Actor,
  id: string,
): Promise<Result> {
  if (!canManageTestimonials(actor))
    return { ok: false, error: "Only admins can delete testimonials." };
  const done = await db
    .delete(t.testimonials)
    .where(eq(t.testimonials.id, id))
    .returning({ id: t.testimonials.id });
  return done.length
    ? { ok: true, id }
    : { ok: false, error: "That testimonial no longer exists." };
}

export type AdminTestimonial = typeof t.testimonials.$inferSelect;

export async function testimonialsForAdmin(
  db: Db,
  actor: Actor,
): Promise<AdminTestimonial[]> {
  if (!canManageTestimonials(actor)) return [];
  return db
    .select()
    .from(t.testimonials)
    .orderBy(desc(t.testimonials.createdAt))
    .limit(200);
}

/** Testimonials shown on the website, newest first. */
export async function shownTestimonials(db: Db, limit: number) {
  return db
    .select()
    .from(t.testimonials)
    .where(eq(t.testimonials.shown, true))
    .orderBy(desc(t.testimonials.createdAt))
    .limit(limit);
}
