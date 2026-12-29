import "server-only";
import { and, eq, gt, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { visibleInCourse } from "@/lib/resources/visibility";
import { closedForAll } from "@/lib/quiz-window";
import type { Db } from "@/db";
import * as t from "@/db/schema";
import type { Role } from "@/db/schema";

/**
 * Every access rule, in one place. These replace Supabase's row-level security
 * (D1 has none), so EVERY read or write of user data must pass through one of
 * these checks on the server. docs/SECURITY_MIGRATION.md maps each old policy
 * to the function here that now enforces it; tests/permissions.test.ts proves them.
 *
 * Conventions:
 * - `actor` is the signed-in user (id + role from profiles), or null.
 * - can*() return booleans; ensure(await can…()) throws Forbidden.
 * - Writes the server makes on its own (orders, payments, enrolments, consent
 *   status, invoice numbers, AI reviews) never take an actor: they live in
 *   server-only modules that no student action can call with chosen values.
 */
export type Actor = { id: string; role: Role } | null;

export class Forbidden extends Error {
  constructor(message = "You don't have access to this.") {
    super(message);
    this.name = "Forbidden";
  }
}
export function ensure(condition: boolean, message?: string): asserts condition {
  if (!condition) throw new Forbidden(message);
}

const now = () => new Date();
export const isAdmin = (a: Actor) => a?.role === "admin";
export const isStaff = (a: Actor) => a?.role === "teacher" || a?.role === "admin";

/** public.teaches(course): the actor is assigned to teach this course. */
export async function teaches(db: Db, a: Actor, courseId: string) {
  if (!a || a.role !== "teacher") return false;
  const row = await db
    .select({ c: t.courseTeachers.courseId })
    .from(t.courseTeachers)
    .where(and(eq(t.courseTeachers.courseId, courseId), eq(t.courseTeachers.teacherId, a.id)))
    .get();
  return Boolean(row);
}

/** Teaches the course, or is an admin: may manage it. */
export async function canManageCourse(db: Db, a: Actor, courseId: string) {
  return isAdmin(a) || (await teaches(db, a, courseId));
}

/** public.is_enrolled(course): a live (unexpired) enrolment. */
export async function isEnrolled(db: Db, a: Actor, courseId: string) {
  if (!a) return false;
  const row = await db
    .select({ id: t.enrolments.id })
    .from(t.enrolments)
    .where(
      and(
        eq(t.enrolments.studentId, a.id),
        eq(t.enrolments.courseId, courseId),
        or(isNull(t.enrolments.expiresAt), gt(t.enrolments.expiresAt, now())),
      ),
    )
    .get();
  return Boolean(row);
}

/** The student is in this batch (their enrolment's batch, while the enrolment is live). */
export async function inBatch(db: Db, a: Actor, batchId: string) {
  if (!a) return false;
  const row = await db
    .select({ id: t.enrolments.id })
    .from(t.enrolments)
    .where(
      and(
        eq(t.enrolments.studentId, a.id),
        eq(t.enrolments.batchId, batchId),
        or(isNull(t.enrolments.expiresAt), gt(t.enrolments.expiresAt, now())),
      ),
    )
    .get();
  return Boolean(row);
}

/**
 * The actor teaches this student: the student's batch (in the given course, or
 * any course) is the actor's, and they still teach that course. Other
 * teachers of the same course don't count.
 */
export async function teachesStudent(db: Db, a: Actor, studentId: string, courseId?: string) {
  if (!a || a.role !== "teacher") return false;
  const row = await db
    .select({ id: t.enrolments.id })
    .from(t.enrolments)
    .innerJoin(t.batches, eq(t.batches.id, t.enrolments.batchId))
    .innerJoin(t.courseTeachers, and(eq(t.courseTeachers.courseId, t.batches.courseId), eq(t.courseTeachers.teacherId, t.batches.teacherId)))
    .where(
      and(
        eq(t.enrolments.studentId, studentId),
        eq(t.batches.teacherId, a.id),
        courseId ? eq(t.enrolments.courseId, courseId) : undefined,
      ),
    )
    .get();
  return Boolean(row);
}

/**
 * public.can_view_student(student): the student themself, an admin, or the
 * teacher of one of the student's batches. Guards personal details, progress,
 * attempts, submissions and files.
 */
export async function canViewStudent(db: Db, a: Actor, studentId: string) {
  if (!a) return false;
  if (a.id === studentId || isAdmin(a)) return true;
  return teachesStudent(db, a, studentId);
}

// ───────────── Profiles ─────────────

/** profiles select: self, admin, a teacher of theirs, or anyone's teacher profile (names on course pages). */
export async function canReadProfile(db: Db, a: Actor, profileId: string) {
  const target = await db.select({ role: t.profiles.role }).from(t.profiles).where(eq(t.profiles.id, profileId)).get();
  if (target?.role === "teacher") return true;
  return canViewStudent(db, a, profileId);
}
/** profiles/students/profile_details update: self or admin. */
export const canEditProfile = (a: Actor, profileId: string) => Boolean(a) && (a!.id === profileId || isAdmin(a));
/** guard_role_change: only an admin changes roles. */
export const canChangeRole = (a: Actor) => isAdmin(a);
/** profile_details select: personal details (mobile, parent mobile, school…). */
export const canReadPersonalDetails = canViewStudent;

// ───────────── Courses & lessons ─────────────

type CourseLike = { id: string; status: string };

/** courses select: published, staff of it, or a student enrolled in it. Also chapters/syllabus. */
export async function canReadCourse(db: Db, a: Actor, course: CourseLike) {
  // Enrolled students too: free enrolment lets them join a course still being prepared.
  return course.status === "published" || (await canManageCourse(db, a, course.id)) || (await isEnrolled(db, a, course.id));
}
export const canCreateCourse = (a: Actor) => isAdmin(a);
export const canDeleteCourse = (a: Actor) => isAdmin(a);
/** courses update; chapters/lessons/tests/assignments/assessments writes. */
export const canEditCourse = canManageCourse;
/** course_teachers writes. */
export const canAssignTeachers = (a: Actor) => isAdmin(a);

/** lessons select: enrolled, staff of it, or a free preview of a published course. */
export async function canReadLesson(db: Db, a: Actor, lesson: { courseId: string; isFreePreview: boolean }) {
  if (await isEnrolled(db, a, lesson.courseId)) return true;
  if (await canManageCourse(db, a, lesson.courseId)) return true;
  if (!lesson.isFreePreview) return false;
  const c = await db.select({ status: t.courses.status }).from(t.courses).where(eq(t.courses.id, lesson.courseId)).get();
  return c?.status === "published";
}

/** Notes, assignments and the legacy quizzes of a course: enrolled or staff. */
export async function canReadCourseMaterial(db: Db, a: Actor, courseId: string) {
  return (await isEnrolled(db, a, courseId)) || (await canManageCourse(db, a, courseId));
}

/** enrolments select: the student, their batch's teacher, admin. */
export async function canReadEnrolment(db: Db, a: Actor, e: { studentId: string; courseId: string }) {
  return Boolean(a) && (a!.id === e.studentId || isAdmin(a) || (await teachesStudent(db, a, e.studentId, e.courseId)));
}

/** lesson_progress / quiz_attempts / submissions select. */
export const canReadStudentWork = canViewStudent;
/** lesson_progress write: only the student, for themself. */
export const canWriteOwnProgress = (a: Actor, studentId: string) => a?.role === "student" && a.id === studentId;

// ───────────── Assessments ─────────────

type AssessmentLike = { id: string; courseId: string; status: string; batchId: string | null };

/**
 * public.can_take_assessment: published, enrolled, and in one of the batches it was published to
 * (assessment_batches). Older quizzes with no batch list fall back to their single batch, or the
 * whole course when they had none. Whether it is open right now is quizState's job.
 */
export async function canTakeAssessment(db: Db, a: Actor, x: AssessmentLike) {
  if (!a || x.status !== "published") return false;
  if (!(await isEnrolled(db, a, x.courseId))) return false;
  const AB = t.assessmentBatches;
  const listed = await db.select({ batchId: AB.batchId }).from(AB).where(eq(AB.assessmentId, x.id));
  if (listed.length) {
    for (const b of listed) if (await inBatch(db, a, b.batchId)) return true;
    return false;
  }
  return x.batchId == null || (await inBatch(db, a, x.batchId));
}

export async function hasAttempted(db: Db, a: Actor, assessmentId: string) {
  if (!a) return false;
  const row = await db
    .select({ id: t.assessmentAttempts.id })
    .from(t.assessmentAttempts)
    .where(and(eq(t.assessmentAttempts.assessmentId, assessmentId), eq(t.assessmentAttempts.studentId, a.id)))
    .get();
  return Boolean(row);
}

/** public.results_published: the student's own grade for it has been published. */
export async function resultsPublished(db: Db, a: Actor, assessmentId: string) {
  if (!a) return false;
  const row = await db
    .select({ id: t.assessmentAttempts.id })
    .from(t.assessmentAttempts)
    .innerJoin(t.attemptGrades, eq(t.attemptGrades.attemptId, t.assessmentAttempts.id))
    .where(
      and(
        eq(t.assessmentAttempts.assessmentId, assessmentId),
        eq(t.assessmentAttempts.studentId, a.id),
        isNotNull(t.attemptGrades.publishedAt),
      ),
    )
    .get();
  return Boolean(row);
}

/** assessments select for students: can take it now, or already did. Staff: canManageCourse. */
export async function canReadAssessment(db: Db, a: Actor, x: AssessmentLike) {
  if (await canManageCourse(db, a, x.courseId)) return true;
  return (await canTakeAssessment(db, a, x)) || (await hasAttempted(db, a, x.id));
}

/**
 * The full answer key of an assessment (every question's correct answer, mark scheme and reason):
 * the course's teachers and admins only. A student gets the key only for the questions on their own
 * paper, as part of their corrected sheet, and only once it is released (canSeeCorrectedSheet).
 */
export async function canSeeAnswerKey(db: Db, a: Actor, x: { id: string; courseId: string }) {
  return canManageCourse(db, a, x.courseId);
}

/**
 * Has the corrected sheet of an assessment been released to this student? Yes when it has closed,
 * when its results were released to everyone, when the teacher released it for the student's
 * batch in the course ("Release corrected sheet"), or when the teacher confirmed this student's
 * marks with "Show the corrected sheet now", whichever comes first.
 */
export async function sheetReleasedFor(
  db: Db,
  studentId: string,
  x: { id: string; courseId: string; closesAt: Date | null; resultsReleasedAt: Date | null },
  now = new Date(),
) {
  if (x.resultsReleasedAt || closedForAll(x.closesAt, now)) return true;
  const own = await db
    .select({ at: t.attemptGrades.sheetReleasedAt })
    .from(t.attemptGrades)
    .innerJoin(t.assessmentAttempts, eq(t.assessmentAttempts.id, t.attemptGrades.attemptId))
    .where(and(eq(t.assessmentAttempts.assessmentId, x.id), eq(t.assessmentAttempts.studentId, studentId), isNotNull(t.attemptGrades.sheetReleasedAt)))
    .get();
  if (own) return true;
  const row = await db
    .select({ id: t.assessmentBatches.batchId })
    .from(t.assessmentBatches)
    .innerJoin(t.enrolments, eq(t.enrolments.batchId, t.assessmentBatches.batchId))
    .where(
      and(
        eq(t.assessmentBatches.assessmentId, x.id),
        isNotNull(t.assessmentBatches.releasedAt),
        eq(t.enrolments.studentId, studentId),
        eq(t.enrolments.courseId, x.courseId),
      ),
    )
    .get();
  return Boolean(row);
}

/**
 * "Release corrected sheet" for one batch of a course: an admin, or that batch's own teacher.
 */
export async function canReleaseSheet(db: Db, a: Actor, w: { courseId: string; batchId: string }) {
  if (!a) return false;
  const batch = await db
    .select({ teacherId: t.batches.teacherId })
    .from(t.batches)
    .where(and(eq(t.batches.id, w.batchId), eq(t.batches.courseId, w.courseId)))
    .get();
  if (!batch) return false;
  return isAdmin(a) || (a.role === "teacher" && batch.teacherId === a.id);
}

/**
 * A student's corrected sheet (each answer right or wrong, the correct answers, marks, mark scheme
 * and feedback): the student only after they have submitted AND it is released for them; their
 * batch's teacher and admins any time. Before release a student gets only their overall mark.
 */
export async function canSeeCorrectedSheet(
  db: Db,
  a: Actor,
  x: { id: string; courseId: string; closesAt: Date | null; resultsReleasedAt: Date | null },
  studentId: string,
  now = new Date(),
) {
  if (!a) return false;
  if (a.id !== studentId) return canGradeStudent(db, a, { studentId, courseId: x.courseId });
  return (await hasAttempted(db, a, x.id)) && (await sheetReleasedFor(db, studentId, x, now));
}

/**
 * Marking one student's work in a course (attempts, AI reviews, submissions):
 * an admin, or the teacher of the student's batch in that course.
 */
export async function canGradeStudent(db: Db, a: Actor, w: { studentId: string; courseId: string }) {
  return isAdmin(a) || (await teachesStudent(db, a, w.studentId, w.courseId));
}

/** assessment_attempts / attempt files select: the student, their batch's teacher, or an admin. */
export async function canReadAttempt(db: Db, a: Actor, attempt: { studentId: string; courseId: string }) {
  return (Boolean(a) && a!.id === attempt.studentId) || (await canGradeStudent(db, a, attempt));
}
/** Course-wide assessment work (questions, publishing the course's quizzes): staff of the course. */
export const canGrade = canManageCourse;
/**
 * attempt_grades select: the student's batch teacher or an admin; the student their own OVERALL mark
 * as soon as it is marked. The per-question marks and feedback go to the student only with the
 * corrected sheet (canSeeCorrectedSheet).
 */
export async function canReadGrade(db: Db, a: Actor, g: { studentId: string; courseId: string }) {
  if (await canGradeStudent(db, a, g)) return true;
  return Boolean(a) && a!.id === g.studentId;
}

/**
 * What a student may see of a question before results are published: never the
 * answer or explanation (get_quiz / assessment_paper only ever returned these fields).
 */
export function toPaperQuestion<Q extends { id: string; position: number; type: string; prompt: string; options: unknown; marks: number }>(
  q: Q,
) {
  return { id: q.id, position: q.position, type: q.type, prompt: q.prompt, options: q.options, marks: q.marks };
}

// ───────────── Batches ─────────────

/** batches writes (create, rename, set teacher, move students): admins only. */
export const canManageBatch = (a: Actor) => isAdmin(a);

/** A teacher opens a new batch of a course they teach, taught by themselves (admin: any course). */
export const canCreateBatch = async (db: Db, a: Actor, courseId: string) => isAdmin(a) || (await teaches(db, a, courseId));

/**
 * Moving a student between batches of a course. Admin: any. Teacher: only
 * between their own batches of a course they teach, for a student who is in
 * one of those batches (or still waiting for one).
 */
export async function canMoveStudentToBatch(db: Db, a: Actor, m: { studentId: string; courseId: string; batchId: string }) {
  if (isAdmin(a)) return true;
  if (!a || a.role !== "teacher" || !(await teaches(db, a, m.courseId))) return false;
  const [target, current] = await Promise.all([
    db.select({ teacherId: t.batches.teacherId }).from(t.batches).where(and(eq(t.batches.id, m.batchId), eq(t.batches.courseId, m.courseId))).get(),
    db
      .select({ teacherId: t.batches.teacherId, batchId: t.enrolments.batchId })
      .from(t.enrolments)
      .leftJoin(t.batches, eq(t.batches.id, t.enrolments.batchId))
      .where(and(eq(t.enrolments.studentId, m.studentId), eq(t.enrolments.courseId, m.courseId)))
      .get(),
  ]);
  if (!target || target.teacherId !== a.id || !current) return false;
  return current.batchId == null || current.teacherId === a.id;
}
/** batches select: staff of the course (names, e.g. to target a quiz), or a student in it. */
export const canReadBatch = async (db: Db, a: Actor, b: { id: string; courseId: string }) =>
  (await canManageCourse(db, a, b.courseId)) || (await inBatch(db, a, b.id));

// ───────────── Doubts ─────────────

type DoubtLike = { studentId: string; courseId: string; teacherId: string | null };

/** The teacher a doubt is routed to (the student's assigned teacher for the course), while they still teach it. */
/** The teacher of the asking student's batch in the doubt's course (doubts.teacher_id mirrors it). */
async function isDoubtTeacher(db: Db, a: Actor, d: DoubtLike) {
  return a?.role === "teacher" && d.teacherId === a.id && (await teachesStudent(db, a, d.studentId, d.courseId));
}

/**
 * doubts / doubt_replies / doubt_attachments select: the student who asked,
 * the teacher it's routed to, or an admin. Other teachers of the course don't see it.
 */
export async function canReadDoubt(db: Db, a: Actor, d: DoubtLike) {
  return Boolean(a) && (a!.id === d.studentId || isAdmin(a) || (await isDoubtTeacher(db, a, d)));
}
/** doubts insert: a student, for themself, in a course they're enrolled in. */
export async function canAskDoubt(db: Db, a: Actor, courseId: string) {
  return a?.role === "student" && (await isEnrolled(db, a, courseId));
}
/** doubt_replies insert: the asking student (follow-ups), the routed teacher, or an admin. */
export const canReplyToDoubt = canReadDoubt;
/** doubts update (status Answered/Closed): the routed teacher or an admin. */
export async function canUpdateDoubtStatus(db: Db, a: Actor, d: DoubtLike) {
  return isAdmin(a) || (await isDoubtTeacher(db, a, d));
}
/** The AI's answer to a doubt: approved or corrected by the routed teacher or an admin. */
export const canReviewDoubtAi = canUpdateDoubtStatus;
/** "Ask AI again" on a doubt the AI couldn't answer (e.g. after new resources were added): the routed teacher or an admin. */
export const canRetryDoubtAi = canUpdateDoubtStatus;
/** doubt_attachments insert: the asking student, or the routed teacher on a reply. */
export async function canAttachToDoubt(db: Db, a: Actor, d: DoubtLike) {
  return Boolean(a) && (a!.id === d.studentId || (await isDoubtTeacher(db, a, d)));
}

// ───────────── Submissions ─────────────

/** submissions insert: the student, for themself, enrolled in the course. Marks are never theirs to set. */
export async function canSubmit(db: Db, a: Actor, courseId: string) {
  return a?.role === "student" && (await isEnrolled(db, a, courseId));
}
/** submissions update (grading). */
export const canGradeSubmission = canGradeStudent;

// ───────────── Commerce ─────────────

/** orders / payments select: the buyer or admin. Writes are server-only (lib/data/orders). */
export const canReadOrder = (a: Actor, o: { userId: string }) => Boolean(a) && (a!.id === o.userId || isAdmin(a));
export const canManageCoupons = (a: Actor) => isAdmin(a);

// ───────────── Curriculum, content review, library, AI tools ─────────────

/** qualifications/units/topics/outcomes select: approved, or staff. Writes: admin. */
export const canReadQualification = (a: Actor, q: { status: string }) => q.status === "approved" || isStaff(a);
export const canEditCurriculum = (a: Actor) => isAdmin(a);
/** bank_questions, diagrams (incl. answers), content_reviews: staff only. */
export const canUseQuestionBank = (a: Actor) => isStaff(a);
/** error_reports: anyone signed in reports; reporter or staff reads; staff updates. */
export const canReportError = (a: Actor) => Boolean(a);
export const canReadErrorReport = (a: Actor, r: { reporterId: string }) => Boolean(a) && (a!.id === r.reporterId || isStaff(a));
/** resources / resource_chunks: admin only. Library search: teachers and admins. */
export const canManageLibrary = (a: Actor) => isAdmin(a);
export const canSearchLibrary = (a: Actor) => isStaff(a);
/** library_questions select: own, or admin. */
export const canReadLibraryQuestion = (a: Actor, q: { teacherId: string }) => Boolean(a) && (a!.id === q.teacherId || isAdmin(a));
/** teacher_generations: own, for a course they teach. */
export async function canUseTeacherTools(db: Db, a: Actor, courseId: string) {
  return teaches(db, a, courseId);
}

// ───────────── Course resources and the AI assistant ─────────────

/**
 * course_resources: the course's teachers and admins upload to a course and
 * search it. Which files each sees comes from canSeeCourseResource.
 */
export const canManageCourseResources = canManageCourse;

export type ResourceRef = { id: string; courseId: string; scope: string; uploadedBy: string | null };

/**
 * Seeing, opening and downloading one resource. Admins: every file. A teacher:
 * only the files they uploaded themselves, in a course they teach. Teachers
 * never open admin Library files; the AI reads those on their behalf
 * (lib/resources/visibility.ts visibleInCourse) and names them as sources only.
 */
export async function canSeeCourseResource(db: Db, a: Actor, r: ResourceRef) {
  if (isAdmin(a)) return true;
  if (a?.role !== "teacher") return false;
  return r.scope === "private" && r.uploadedBy === a.id && (await teaches(db, a, r.courseId));
}
/**
 * Whether this actor may share or search this resource in course `courseId`:
 * admins any file usable there; a teacher only their own uploads to that course.
 */
export async function canUseResourceInCourse(db: Db, a: Actor, resourceId: string, courseId: string) {
  if (!a || !isStaff(a)) return false;
  if (isAdmin(a)) {
    const rows = await db.all<{ ok: number }>(
      sql`select 1 as ok from course_resources r where r.id = ${resourceId} and ${visibleInCourse("r", courseId, { id: a.id, admin: true })} limit 1`,
    );
    return rows.length > 0;
  }
  if (!(await teaches(db, a, courseId))) return false;
  const r = await db
    .select({ id: t.courseResources.id })
    .from(t.courseResources)
    .where(and(eq(t.courseResources.id, resourceId), eq(t.courseResources.courseId, courseId), eq(t.courseResources.scope, "private"), eq(t.courseResources.uploadedBy, a.id)))
    .get();
  return Boolean(r);
}
/** Replace, re-read and delete: admins any file; a teacher only their own private files. */
export async function canEditCourseResource(db: Db, a: Actor, r: ResourceRef) {
  if (isAdmin(a)) return true;
  return a?.role === "teacher" && r.scope === "private" && r.uploadedBy === a.id && (await teaches(db, a, r.courseId));
}
/** Sharing a resource with a course's students: admins any file, a teacher their own uploads (limited to shareableBatchIds). */
export const canShareCourseResource = canUseResourceInCourse;
/** The batches an actor may share a course's resources with: admins every batch; a teacher only their own. */
export async function shareableBatchIds(db: Db, a: Actor, courseId: string): Promise<string[]> {
  if (!a || !isStaff(a)) return [];
  const B = t.batches;
  const rows = await db
    .select({ id: B.id })
    .from(B)
    .where(isAdmin(a) ? eq(B.courseId, courseId) : and(eq(B.courseId, courseId), eq(B.teacherId, a.id)));
  if (!isAdmin(a) && !(await teaches(db, a, courseId))) return [];
  return rows.map((r) => r.id);
}
/**
 * A student opens a resource only when their (unexpired) enrolment's batch
 * has it shared and that share is switched on. The batch may be in any
 * course the file reaches, not only its home course.
 */
export async function canStudentOpenResource(db: Db, a: Actor, r: { id: string; status: string }) {
  if (a?.role !== "student" || r.status === "uploading" || r.status === "failed") return false;
  const E = t.enrolments;
  const S = t.courseResourceShares;
  const row = await db
    .select({ batchId: S.batchId })
    .from(E)
    .innerJoin(S, and(eq(S.batchId, E.batchId), eq(S.resourceId, r.id), eq(S.enabled, true)))
    .where(and(eq(E.studentId, a.id), or(isNull(E.expiresAt), gt(E.expiresAt, now()))))
    .get();
  return Boolean(row);
}
/** resources/<courseId>/<resourceId>/<file> → whether this actor may read that file. */
async function canReadResourceFile(db: Db, a: Actor, courseId: string, resourceId: string | undefined) {
  if (!resourceId) return false;
  const R = t.courseResources;
  const r = await db
    .select({ id: R.id, courseId: R.courseId, scope: R.scope, uploadedBy: R.uploadedBy, status: R.status })
    .from(R)
    .where(and(eq(R.id, resourceId), eq(R.courseId, courseId)))
    .get();
  if (!r) return false;
  return (await canSeeCourseResource(db, a, r)) || (await canStudentOpenResource(db, a, r));
}
/** The AI assistant for a course: its teachers (admins manage resources but don't generate). */
export const canUseAiAssistant = (db: Db, a: Actor, courseId: string) => teaches(db, a, courseId);
/** ai_drafts: edited, published or deleted by the course's teachers and admins. */
export async function canEditAiDraft(db: Db, a: Actor, d: { courseId: string }) {
  return canManageCourse(db, a, d.courseId);
}
/**
 * ai_drafts a student may see: published notes and flashcards of a course they're enrolled in,
 * and, when shared with one batch, only if they're in it.
 */
export async function canReadPublishedAiDraft(db: Db, a: Actor, d: { id?: string; courseId: string; tool: string; status: string; batchId?: string | null }) {
  if (await canManageCourse(db, a, d.courseId)) return true;
  if (d.status !== "published" || (d.tool !== "notes" && d.tool !== "flashcards") || !(await isEnrolled(db, a, d.courseId))) return false;
  // Shared with one or more batches (ai_draft_batches); older shares keep their single batch.
  if (d.id) {
    const listed = await db.select({ batchId: t.aiDraftBatches.batchId }).from(t.aiDraftBatches).where(eq(t.aiDraftBatches.draftId, d.id));
    if (listed.length) {
      for (const b of listed) if (await inBatch(db, a, b.batchId)) return true;
      return false;
    }
  }
  return !d.batchId || (await inBatch(db, a, d.batchId));
}

/**
 * Publishing a quiz, test or assessment (or sharing notes and flashcards) to batches: at least one
 * batch must be chosen, every one must belong to the course, and a teacher may only choose their
 * own batches (admins any). Never "everyone" without a choice.
 */
export async function canPublishToBatches(db: Db, a: Actor, x: { courseId: string; batchIds: string[] }) {
  if (!x.batchIds.length || !(await canManageCourse(db, a, x.courseId))) return false;
  for (const batchId of x.batchIds) if (!(await canShareDraftWithBatch(db, a, { courseId: x.courseId, batchId }))) return false;
  return true;
}

/**
 * Sharing an AI draft (or the quiz made from it) with students: a teacher shares with their own
 * batches of the course; null (everyone enrolled) is for admins, or a teacher who is the course's
 * only teacher. Admins share with any batch of the course.
 */
export async function canShareDraftWithBatch(db: Db, a: Actor, x: { courseId: string; batchId: string | null }) {
  if (!(await canManageCourse(db, a, x.courseId))) return false;
  if (x.batchId === null) {
    if (isAdmin(a)) return true;
    const others = await db
      .select({ id: t.courseTeachers.teacherId })
      .from(t.courseTeachers)
      .where(and(eq(t.courseTeachers.courseId, x.courseId), ne(t.courseTeachers.teacherId, a!.id)))
      .get();
    return !others;
  }
  const b = await db.select({ courseId: t.batches.courseId, teacherId: t.batches.teacherId }).from(t.batches).where(eq(t.batches.id, x.batchId)).get();
  if (!b || b.courseId !== x.courseId) return false;
  return isAdmin(a) || b.teacherId === a!.id;
}
/** ai_usage: the admin's monthly view only. */
export const canViewAiUsage = (a: Actor) => isAdmin(a);

// ───────────── Files (R2) ─────────────

/**
 * Storage keys are "<area>/<owner>/<file>":
 *   notes/<courseId>/…        enrolled or staff read; staff write
 *   submissions/<studentId>/… the student uploads; they or their teachers read
 *   doubts/<studentId>/…      same
 *   attempts/<studentId>/…    same
 *   replies/<teacherId>/…     a teacher's files on doubt replies; staff read directly,
 *                             students only through links made after canReadDoubt
 *   avatars/<profileId>/…     owner writes; anyone reads
 *   library/…                 admin only
 *   resources/<courseId>/<resourceId>/…  originals: admins; a teacher only their own
 *                             uploads (canSeeCourseResource); students whose batch
 *                             it's shared with (switched on). Never a teacher for
 *                             admin Library files: the AI uses those for them.
 *   ai-index/…                never served: page text for Cloudflare AI Search
 */
export async function canReadFile(db: Db, a: Actor, key: string) {
  const [area, owner, sub] = key.split("/");
  if (!owner) return false;
  switch (area) {
    case "notes":
      return canReadCourseMaterial(db, a, owner);
    case "submissions":
    case "doubts":
    case "attempts":
      return canViewStudent(db, a, owner);
    case "replies":
      return isStaff(a);
    case "avatars":
      return true;
    case "library":
      return isAdmin(a);
    case "resources":
      return canReadResourceFile(db, a, owner, sub);
    default:
      return false;
  }
}
export async function canWriteFile(db: Db, a: Actor, key: string) {
  const [area, owner] = key.split("/");
  if (!a || !owner) return false;
  switch (area) {
    case "notes":
      return canManageCourse(db, a, owner);
    case "submissions":
    case "doubts":
    case "attempts":
      return a.role === "student" && a.id === owner;
    case "replies":
      return isStaff(a) && a.id === owner;
    case "avatars":
      return a.id === owner;
    case "library":
      return isAdmin(a);
    case "resources":
      return canManageCourseResources(db, a, owner);
    default:
      return false;
  }
}

// ───────────── Brain Arena ─────────────

/** Brain Arena is the students' world: free play, profile, leaderboards, multiplayer. */
export const canPlayArena = (a: Actor) => a?.role === "student";

/**
 * A live "play with a friend" room: its host, or the one friend who joined it. While the second
 * seat is free, any student with the invite link may take it, unless the room has closed or
 * expired, or they've turned off game invites.
 */
export function canEnterArenaRoom(
  a: Actor,
  room: { hostId: string; guestId: string | null; status: string; expiresAt: Date },
  opts: { blocksInvites: boolean; now?: Date },
): "host" | "guest" | "join" | null {
  if (!canPlayArena(a)) return null;
  if (room.hostId === a!.id) return "host";
  if (room.guestId === a!.id) return "guest";
  const now = opts.now ?? new Date();
  if (room.guestId || room.status === "closed" || room.expiresAt.getTime() <= now.getTime() || opts.blocksInvites) return null;
  return "join";
}

// ───────────── Reviews ─────────────

/** Lessons a student must finish in a course before reviewing it (every lesson, if the course has fewer). */
export const REVIEW_MIN_LESSONS = 5;

/** Lessons in a course, and how many this student has finished. */
export async function lessonsDone(db: Db, studentId: string, courseId: string) {
  const row = await db
    .select({
      total: sql<number>`count(*)`,
      done: sql<number>`sum(case when ${t.lessonProgress.completed} = 1 then 1 else 0 end)`,
    })
    .from(t.lessons)
    .leftJoin(t.lessonProgress, and(eq(t.lessonProgress.lessonId, t.lessons.id), eq(t.lessonProgress.studentId, studentId)))
    .where(eq(t.lessons.courseId, courseId))
    .get();
  return { total: Number(row?.total ?? 0), done: Number(row?.done ?? 0) };
}

/** course_reviews insert/update: an enrolled student who finished the course, or at least REVIEW_MIN_LESSONS of its lessons. */
export async function canReviewCourse(db: Db, a: Actor, courseId: string) {
  if (a?.role !== "student" || !(await isEnrolled(db, a, courseId))) return false;
  const { total, done } = await lessonsDone(db, a.id, courseId);
  return total > 0 && done >= Math.min(REVIEW_MIN_LESSONS, total);
}

/** Approving or rejecting reviews (nothing is public until approved): admins only. */
export const canModerateReviews = (a: Actor) => isAdmin(a);
/** Only admins add, edit, hide or delete past students' testimonials. */
export const canManageTestimonials = (a: Actor) => isAdmin(a);
