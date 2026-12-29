import "server-only";

import { and, avg, count, desc, eq, inArray, isNotNull } from "drizzle-orm";
import type { Db } from "@/db";
import * as t from "@/db/schema";
import { canModerateReviews, canReviewCourse, lessonsDone, REVIEW_MIN_LESSONS, type Actor } from "@/lib/permissions";
import { courseBatchBase } from "@/lib/data/batches";
import { shownTestimonials } from "@/lib/data/testimonials";

export const REVIEW_MAX_CHARS = 500;
export const REVIEW_MIN_CHARS = 10;

export type MyCourseReview = {
  courseId: string;
  /** "IB Economics HL": the course named from its programme, board, subject and level. */
  label: string;
  done: number;
  total: number;
  /** Lessons still to finish before a review can be written (0 = can review now). */
  toGo: number;
  review: { rating: number; body: string; showPhoto: boolean; status: t.ReviewStatus } | null;
};

/** Every course the student is enrolled in, with how close they are to reviewing it and their review if any. */
export async function myCourseReviews(db: Db, studentId: string): Promise<MyCourseReview[]> {
  const courses = await db
    .select({ id: t.courses.id })
    .from(t.enrolments)
    .innerJoin(t.courses, eq(t.courses.id, t.enrolments.courseId))
    .where(eq(t.enrolments.studentId, studentId));
  const reviews = await db.select().from(t.courseReviews).where(eq(t.courseReviews.studentId, studentId));
  return Promise.all(
    courses.map(async (c) => {
      const { total, done } = await lessonsDone(db, studentId, c.id);
      const r = reviews.find((x) => x.courseId === c.id);
      return {
        courseId: c.id,
        label: await courseBatchBase(db, c.id),
        done,
        total,
        toGo: total === 0 ? REVIEW_MIN_LESSONS : Math.max(0, Math.min(REVIEW_MIN_LESSONS, total) - done),
        review: r ? { rating: r.rating, body: r.body, showPhoto: r.showPhoto, status: r.status } : null,
      };
    }),
  );
}

export type ReviewInput = { courseId: string; rating: number; body: string; showPhoto: boolean };
type Result = { ok: true } | { ok: false; error: string };

/** Saves (or replaces) the student's review of a course. It waits for an admin again before it's public. */
export async function saveReview(db: Db, actor: Actor, input: ReviewInput): Promise<Result> {
  if (!(await canReviewCourse(db, actor, input.courseId))) {
    return { ok: false, error: `You can review a course after finishing ${REVIEW_MIN_LESSONS} of its lessons (or all of them).` };
  }
  const rating = Math.round(Number(input.rating));
  if (!(rating >= 1 && rating <= 5)) return { ok: false, error: "Choose from 1 to 5 stars." };
  const body = input.body.trim().replace(/\s+/g, " ");
  if (body.length < REVIEW_MIN_CHARS) return { ok: false, error: `Write at least ${REVIEW_MIN_CHARS} characters.` };
  if (body.length > REVIEW_MAX_CHARS) return { ok: false, error: `Keep it under ${REVIEW_MAX_CHARS} characters.` };
  const values = { rating, body, showPhoto: Boolean(input.showPhoto), status: "pending" as const, reviewedBy: null, reviewedAt: null };
  await db
    .insert(t.courseReviews)
    .values({ studentId: actor!.id, courseId: input.courseId, ...values })
    .onConflictDoUpdate({ target: [t.courseReviews.studentId, t.courseReviews.courseId], set: { ...values, updatedAt: new Date() } });
  return { ok: true };
}

/** An admin approves (public) or rejects a review. */
export async function moderateReview(db: Db, actor: Actor, reviewId: string, approve: boolean): Promise<Result> {
  if (!canModerateReviews(actor)) return { ok: false, error: "Only admins can approve reviews." };
  const done = await db
    .update(t.courseReviews)
    .set({ status: approve ? "approved" : "rejected", reviewedBy: actor!.id, reviewedAt: new Date() })
    .where(eq(t.courseReviews.id, reviewId))
    .returning({ id: t.courseReviews.id });
  return done.length ? { ok: true } : { ok: false, error: "That review no longer exists." };
}

export type AdminReview = {
  id: string;
  studentName: string;
  studentId: string;
  courseId: string;
  courseLabel: string;
  rating: number;
  body: string;
  status: t.ReviewStatus;
  createdAt: Date;
};

/** Reviews for the admin: waiting first, then the most recently decided. */
export async function reviewsForAdmin(db: Db, actor: Actor, status: t.ReviewStatus): Promise<AdminReview[]> {
  if (!canModerateReviews(actor)) return [];
  const rows = await db
    .select({
      id: t.courseReviews.id,
      studentName: t.profiles.fullName,
      studentId: t.courseReviews.studentId,
      courseId: t.courseReviews.courseId,
      rating: t.courseReviews.rating,
      body: t.courseReviews.body,
      status: t.courseReviews.status,
      createdAt: t.courseReviews.createdAt,
    })
    .from(t.courseReviews)
    .innerJoin(t.profiles, eq(t.profiles.id, t.courseReviews.studentId))
    .where(eq(t.courseReviews.status, status))
    .orderBy(desc(t.courseReviews.updatedAt))
    .limit(200);
  const labels = await courseLabels(db, rows.map((r) => r.courseId));
  return rows.map((r) => ({ ...r, studentName: r.studentName || "Student", courseLabel: labels.get(r.courseId) ?? "Course" }));
}

export type PublicReview = {
  id: string;
  firstName: string;
  courseLabel: string;
  rating: number;
  body: string;
  /** Earned in the app: the course, "Top scorer", "Brain Arena champion". */
  badges: string[];
  /** Only when the student uploaded a picture and agreed to show it. */
  photoUrl: string | null;
  /** When it was approved (course review) or added (past student's testimonial). */
  at: number;
};

/** A "Top scorer" averages at least this share of the marks across at least two released results in the course. */
const TOP_SCORE = 0.85;
/** The Brain Arena "Champion" badge: 10 wins against friends. */
const CHAMPION_WINS = 10;

/**
 * Everything on the website: approved course reviews plus shown past-student
 * testimonials. How many, and their average rating rounded to the nearest half star.
 */
export async function reviewSummary(db: Db): Promise<{ count: number; average: number }> {
  const [r, p] = await Promise.all([
    db.select({ n: count(), avg: avg(t.courseReviews.rating) }).from(t.courseReviews).where(eq(t.courseReviews.status, "approved")).get(),
    db.select({ n: count(), avg: avg(t.testimonials.rating) }).from(t.testimonials).where(eq(t.testimonials.shown, true)).get(),
  ]);
  const rn = Number(r?.n ?? 0);
  const pn = Number(p?.n ?? 0);
  const n = rn + pn;
  const sum = rn * Number(r?.avg ?? 0) + pn * Number(p?.avg ?? 0);
  return { count: n, average: n ? Math.round((sum / n) * 2) / 2 : 0 };
}

/**
 * Reviews for the public site: approved course reviews and shown past-student
 * testimonials (marked "Past student"), newest first.
 */
export async function publicReviews(db: Db, limit = 6): Promise<PublicReview[]> {
  const [own, past] = await Promise.all([courseReviewCards(db, limit), shownTestimonials(db, limit)]);
  const pastCards: PublicReview[] = past.map((x) => ({
    id: `t-${x.id}`,
    firstName: x.name.trim().split(/\s+/)[0],
    courseLabel: x.courseLabel,
    rating: x.rating,
    body: x.body,
    badges: [x.courseLabel, "Past student", ...(x.detail ? [x.detail] : [])],
    photoUrl: null,
    at: x.createdAt.getTime(),
  }));
  return [...own, ...pastCards].sort((a, b) => b.at - a.at).slice(0, limit);
}

async function courseReviewCards(db: Db, limit: number): Promise<PublicReview[]> {
  const rows = await db
    .select({
      id: t.courseReviews.id,
      studentId: t.courseReviews.studentId,
      courseId: t.courseReviews.courseId,
      rating: t.courseReviews.rating,
      body: t.courseReviews.body,
      showPhoto: t.courseReviews.showPhoto,
      reviewedAt: t.courseReviews.reviewedAt,
      fullName: t.profiles.fullName,
      avatarUrl: t.profiles.avatarUrl,
    })
    .from(t.courseReviews)
    .innerJoin(t.profiles, eq(t.profiles.id, t.courseReviews.studentId))
    .where(eq(t.courseReviews.status, "approved"))
    .orderBy(desc(t.courseReviews.reviewedAt))
    .limit(limit);
  if (rows.length === 0) return [];
  const labels = await courseLabels(db, rows.map((r) => r.courseId));
  const students = [...new Set(rows.map((r) => r.studentId))];
  const [grades, players] = await Promise.all([
    db
      .select({ studentId: t.assessmentAttempts.studentId, courseId: t.assessments.courseId, score: t.attemptGrades.finalScore, max: t.attemptGrades.finalMax })
      .from(t.attemptGrades)
      .innerJoin(t.assessmentAttempts, eq(t.assessmentAttempts.id, t.attemptGrades.attemptId))
      .innerJoin(t.assessments, eq(t.assessments.id, t.assessmentAttempts.assessmentId))
      .where(and(inArray(t.assessmentAttempts.studentId, students), isNotNull(t.attemptGrades.publishedAt))),
    db.select({ id: t.arenaPlayers.profileId, wins: t.arenaPlayers.multiWins }).from(t.arenaPlayers).where(inArray(t.arenaPlayers.profileId, students)),
  ]);
  return rows.map((r) => {
    const label = labels.get(r.courseId) ?? "Course";
    const mine = grades.filter((g) => g.studentId === r.studentId && g.courseId === r.courseId && g.max > 0);
    const share = mine.length ? mine.reduce((s, g) => s + g.score / g.max, 0) / mine.length : 0;
    const badges = [label];
    if (mine.length >= 2 && share >= TOP_SCORE) badges.push("Top scorer");
    if ((players.find((p) => p.id === r.studentId)?.wins ?? 0) >= CHAMPION_WINS) badges.push("Brain Arena champion");
    return {
      id: r.id,
      firstName: (r.fullName || "Student").trim().split(/\s+/)[0],
      courseLabel: label,
      rating: r.rating,
      body: r.body,
      badges,
      photoUrl: r.showPhoto && r.avatarUrl && /^https:\/\//.test(r.avatarUrl) ? r.avatarUrl : null,
      at: r.reviewedAt?.getTime() ?? 0,
    };
  });
}

async function courseLabels(db: Db, ids: string[]) {
  const unique = [...new Set(ids)];
  const names = await Promise.all(unique.map((id) => courseBatchBase(db, id)));
  return new Map(unique.map((id, i) => [id, names[i]]));
}
