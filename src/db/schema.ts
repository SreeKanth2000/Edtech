/**
 * The whole database, for Cloudflare D1 (SQLite) via Drizzle.
 *
 * Ported 1:1 from supabase/migrations (Postgres). The translations:
 * - uuid           → text ids made in app code (crypto.randomUUID)
 * - enums          → text columns limited to the same values (TypeScript + CHECK)
 * - arrays, jsonb  → JSON text (mode: "json")
 * - numeric        → real
 * - timestamptz    → integer milliseconds (mode: "timestamp_ms")
 * - triggers       → app code (updated_at via $onUpdate; new-user rows in the
 *                    Better Auth hooks; role/consent guards in lib/permissions)
 * - RLS policies   → server-side checks in src/lib/permissions.ts
 *                    (map: docs/SECURITY_MIGRATION.md)
 * - functions (get_quiz, course_syllabus, submit_assessment, grade_attempt…)
 *                  → src/lib/data/*
 * - invoice sequence → the counters table
 * - tsvector search  → an FTS5 table made by a hand-written migration
 *
 * Change this file, then `npm run db:generate` to write a migration.
 */
import { sql } from "drizzle-orm";
import { check, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const nowMs = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;
const createdAt = () => integer("created_at", { mode: "timestamp_ms" }).default(nowMs).notNull();
const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .default(nowMs)
    .$onUpdate(() => new Date())
    .notNull();
const ts = (name: string) => integer(name, { mode: "timestamp_ms" });
const bool = (name: string) => integer(name, { mode: "boolean" });
const json = <T>(name: string) => text(name, { mode: "json" }).$type<T>();

// Value sets (the old Postgres enums).
export const ROLES = ["student", "teacher", "admin"] as const;
export const SCHOOL_BOARDS = ["CBSE", "ICSE", "STATE", "OTHER"] as const;
export const CONSENT_STATES = ["pending", "verified"] as const;
export const COURSE_STATUSES = ["draft", "review", "published", "archived"] as const;
export const LESSON_KINDS = ["video", "notes", "quiz", "assignment"] as const;
export const ENROL_SOURCES = ["purchase", "admin", "coupon", "free"] as const;
export const DOUBT_STATUSES = ["open", "answered", "closed"] as const;
export const DOUBT_AI_STATES = ["pending", "working", "answered", "not_covered", "unavailable", "approved"] as const;
export type DoubtAiState = (typeof DOUBT_AI_STATES)[number];
export const ORDER_STATUSES = ["created", "paid", "failed", "refunded"] as const;
export const REVIEW_STATES = ["draft", "review", "approved", "retired"] as const;
export const BANK_QUESTION_TYPES = ["mcq", "calculation", "short", "extended", "data_response", "diagram"] as const;
export { ASSESSMENT_KINDS } from "@/lib/assessment-kinds";
import { ASSESSMENT_KINDS } from "@/lib/assessment-kinds";
export const ASSESSMENT_STATUSES = ["draft", "published"] as const;
export const ASSESSMENT_QUESTION_TYPES = ["mcq", "true_false", "short_answer"] as const;
export const QUESTION_LEVELS = ["easy", "medium", "hard"] as const;
export const GENERATION_KINDS = ["lesson_plan", "slides", "worksheet", "flashcards"] as const;
export const RESOURCE_STATUSES = ["uploading", "pending", "processing", "ready", "no_text", "failed"] as const;
export const AI_REVIEW_STATUSES = ["pending", "running", "done", "failed", "skipped"] as const;
export type Role = (typeof ROLES)[number];

const inList = (col: string, values: readonly string[]) => sql.raw(`${col} in (${values.map((v) => `'${v}'`).join(", ")})`);

// ───────────────────────────── Better Auth ─────────────────────────────
// Field names follow Better Auth's core schema; phoneNumber* come from its phone-number plugin.

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: bool("email_verified").default(false).notNull(),
  image: text("image"),
  phoneNumber: text("phone_number").unique(),
  phoneNumberVerified: bool("phone_number_verified"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

// ───────────────────────────── People ─────────────────────────────

export const profiles = sqliteTable(
  "profiles",
  {
    id: text("id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role", { enum: ROLES }).notNull().default("student"),
    fullName: text("full_name").notNull().default(""),
    phone: text("phone"),
    avatarUrl: text("avatar_url"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check("profiles_role", inList("role", ROLES))],
);

export const students = sqliteTable(
  "students",
  {
    profileId: text("profile_id")
      .primaryKey()
      .references(() => profiles.id, { onDelete: "cascade" }),
    classLevel: integer("class_level"),
    board: text("board", { enum: SCHOOL_BOARDS }),
    schoolName: text("school_name"),
    dateOfBirth: text("date_of_birth"), // YYYY-MM-DD
    consentStatus: text("consent_status", { enum: CONSENT_STATES }).notNull().default("pending"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check("students_class", sql`class_level is null or class_level between 1 and 12`)],
);

export const parentalConsents = sqliteTable(
  "parental_consents",
  {
    id: id(),
    studentId: text("student_id")
      .notNull()
      .references(() => students.profileId, { onDelete: "cascade" }),
    parentName: text("parent_name").notNull(),
    parentPhone: text("parent_phone").notNull(),
    relation: text("relation").notNull(),
    otpHash: text("otp_hash"),
    otpExpiresAt: ts("otp_expires_at"),
    attempts: integer("attempts").notNull().default(0),
    verifiedAt: ts("verified_at"),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [index("parental_consents_student_idx").on(t.studentId, t.createdAt)],
);

export const teachers = sqliteTable("teachers", {
  profileId: text("profile_id")
    .primaryKey()
    .references(() => profiles.id, { onDelete: "cascade" }),
  subjects: json<string[]>("subjects").notNull().default([]),
  bio: text("bio"),
  qualification: text("qualification"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const profileDetails = sqliteTable(
  "profile_details",
  {
    profileId: text("profile_id")
      .primaryKey()
      .references(() => profiles.id, { onDelete: "cascade" }),
    firstName: text("first_name"),
    lastName: text("last_name"),
    mobile: text("mobile"),
    parentMobile: text("parent_mobile"),
    schoolName: text("school_name"),
    grade: text("grade"),
    syllabus: text("syllabus"),
    city: text("city"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("pd_first", sql`first_name is null or length(first_name) <= 50`),
    check("pd_last", sql`last_name is null or length(last_name) <= 50`),
    // D1 rejects LIKE/GLOB patterns over 50 characters: keep these short.
    check("pd_mobile", sql`mobile is null or (length(mobile) = 13 and mobile glob '+91[6-9]*' and substr(mobile, 4) not glob '*[^0-9]*')`),
    check("pd_parent", sql`parent_mobile is null or (length(parent_mobile) = 13 and parent_mobile glob '+91[6-9]*' and substr(parent_mobile, 4) not glob '*[^0-9]*')`),
    check("pd_school", sql`school_name is null or length(school_name) <= 120`),
    check("pd_grade", sql`grade is null or length(grade) <= 40`),
    check("pd_syllabus", sql`syllabus is null or syllabus in ('ibdp', 'igcse', 'a-level', 'other')`),
    check("pd_city", sql`city is null or length(city) <= 80`),
  ],
);

// ───────────────────────────── Catalogue ─────────────────────────────

export const boards = sqliteTable("boards", {
  id: text("id").primaryKey(), // 'ib', 'cie'
  name: text("name").notNull(),
  shortName: text("short_name").notNull(),
  position: integer("position").notNull().default(0),
  active: bool("active").notNull().default(true),
});

export const subjects = sqliteTable("subjects", {
  id: text("id").primaryKey(), // 'economics'
  name: text("name").notNull(),
  position: integer("position").notNull().default(0),
});

export const qualifications = sqliteTable(
  "qualifications",
  {
    id: text("id").primaryKey(), // 'cie-igcse-0455'
    boardId: text("board_id")
      .notNull()
      .references(() => boards.id),
    subjectId: text("subject_id")
      .notNull()
      .references(() => subjects.id),
    name: text("name").notNull(),
    shortName: text("short_name").notNull(),
    code: text("code"),
    levels: json<string[]>("levels").notNull().default([]),
    syllabusVersion: text("syllabus_version").notNull(),
    summary: text("summary").notNull().default(""),
    status: text("status", { enum: REVIEW_STATES }).notNull().default("draft"),
    position: integer("position").notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [index("qualifications_board_subject_idx").on(t.boardId, t.subjectId)],
);

export const units = sqliteTable(
  "units",
  {
    id: text("id").primaryKey(),
    qualificationId: text("qualification_id")
      .notNull()
      .references(() => qualifications.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    title: text("title").notNull(),
    levels: json<string[]>("levels").notNull().default([]),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("units_qualification_idx").on(t.qualificationId, t.position)],
);

export const topics = sqliteTable(
  "topics",
  {
    id: text("id").primaryKey(),
    unitId: text("unit_id")
      .notNull()
      .references(() => units.id, { onDelete: "cascade" }),
    qualificationId: text("qualification_id")
      .notNull()
      .references(() => qualifications.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    title: text("title").notNull(),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("topics_unit_idx").on(t.unitId, t.position)],
);

export const concepts = sqliteTable("concepts", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  summary: text("summary").notNull().default(""),
});

export const learningOutcomes = sqliteTable(
  "learning_outcomes",
  {
    id: text("id").primaryKey(),
    topicId: text("topic_id")
      .notNull()
      .references(() => topics.id, { onDelete: "cascade" }),
    qualificationId: text("qualification_id")
      .notNull()
      .references(() => qualifications.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    statement: text("statement").notNull(),
    levels: json<string[]>("levels").notNull().default([]),
    conceptId: text("concept_id").references(() => concepts.id),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("outcomes_topic_idx").on(t.topicId, t.position), index("outcomes_concept_idx").on(t.conceptId)],
);

export const sources = sqliteTable("sources", {
  id: text("id").primaryKey(),
  citation: text("citation").notNull(),
  url: text("url"),
  licence: text("licence").notNull().default(""),
});

export const bankQuestions = sqliteTable(
  "bank_questions",
  {
    id: text("id").primaryKey(),
    conceptId: text("concept_id")
      .notNull()
      .references(() => concepts.id),
    type: text("type", { enum: BANK_QUESTION_TYPES }).notNull(),
    levels: json<string[]>("levels").notNull().default([]),
    stem: text("stem").notNull(),
    options: json<{ id: string; label: string }[]>("options"),
    answer: text("answer").notNull(),
    markscheme: text("markscheme").notNull().default(""),
    marks: integer("marks").notNull(),
    explanation: text("explanation").notNull().default(""),
    source: text("source").notNull().default("original"),
    reviewState: text("review_state", { enum: REVIEW_STATES }).notNull().default("draft"),
    reviewedBy: text("reviewed_by").references(() => profiles.id),
    reviewedAt: ts("reviewed_at"),
    updatedAt: updatedAt(),
  },
  (t) => [index("bank_questions_concept_idx").on(t.conceptId, t.reviewState), check("bq_marks", sql`marks > 0`)],
);

export const bankQuestionQualifications = sqliteTable(
  "bank_question_qualifications",
  {
    questionId: text("question_id")
      .notNull()
      .references(() => bankQuestions.id, { onDelete: "cascade" }),
    qualificationId: text("qualification_id")
      .notNull()
      .references(() => qualifications.id, { onDelete: "cascade" }),
    syllabusVersion: text("syllabus_version"),
  },
  (t) => [primaryKey({ columns: [t.questionId, t.qualificationId] }), index("bqq_qualification_idx").on(t.qualificationId)],
);

export const diagrams = sqliteTable("diagrams", {
  id: text("id").primaryKey(),
  conceptId: text("concept_id")
    .notNull()
    .references(() => concepts.id),
  title: text("title").notNull(),
  levels: json<string[]>("levels").notNull().default([]),
  task: json<unknown>("task").notNull(),
  answer: json<unknown>("answer").notNull(), // staff-only
  reviewState: text("review_state", { enum: REVIEW_STATES }).notNull().default("draft"),
  updatedAt: updatedAt(),
});

export const diagramQualifications = sqliteTable(
  "diagram_qualifications",
  {
    diagramId: text("diagram_id")
      .notNull()
      .references(() => diagrams.id, { onDelete: "cascade" }),
    qualificationId: text("qualification_id")
      .notNull()
      .references(() => qualifications.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.diagramId, t.qualificationId] })],
);

export const programmes = sqliteTable("programmes", {
  id: text("id").primaryKey(), // 'igcse', 'a-level'
  name: text("name").notNull(),
  helper: text("helper").notNull().default(""),
  ageRange: text("age_range"),
  accent: text("accent").notNull().default("#2f80ff"),
  position: integer("position").notNull().default(0),
  active: bool("active").notNull().default(true),
});

export type OfferingLevel = {
  key: string;
  label: string;
  code: string | null;
  pricePaise: number;
  papers: { name: string; format: string; duration: string; marks: number | null; weight: string }[] | null;
};

export const offerings = sqliteTable(
  "offerings",
  {
    id: text("id").primaryKey(),
    programmeId: text("programme_id")
      .notNull()
      .references(() => programmes.id),
    boardId: text("board_id")
      .notNull()
      .references(() => boards.id),
    subjectId: text("subject_id")
      .notNull()
      .references(() => subjects.id),
    code: text("code"),
    levels: json<OfferingLevel[]>("levels").notNull().default([]),
    grading: text("grading").notNull(),
    examSessions: json<string[]>("exam_sessions").notNull().default([]),
    syllabusYears: text("syllabus_years"),
    notes: text("notes"),
    qualificationId: text("qualification_id"),
    topics: json<string[]>("topics"),
    includes: json<string[]>("includes").notNull().default([]),
    addOn: json<{ name: string; pricePaise: number }>("add_on"),
    position: integer("position").notNull().default(0),
    active: bool("active").notNull().default(true),
  },
  (t) => [index("offerings_programme_subject_idx").on(t.programmeId, t.subjectId, t.position)],
);

// ───────────────────────────── Courses ─────────────────────────────

export const courses = sqliteTable(
  "courses",
  {
    id: id(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    summary: text("summary").notNull().default(""),
    description: text("description").notNull().default(""),
    classLevel: integer("class_level"),
    subject: text("subject").notNull(),
    board: text("board", { enum: SCHOOL_BOARDS }),
    qualificationId: text("qualification_id").references(() => qualifications.id),
    offeringId: text("offering_id").references(() => offerings.id),
    level: text("level"),
    pricePaise: integer("price_paise").notNull().default(0), // GST inclusive
    accessDays: integer("access_days").notNull().default(365),
    status: text("status", { enum: COURSE_STATUSES }).notNull().default("draft"),
    thumbnailUrl: text("thumbnail_url"),
    createdBy: text("created_by").references(() => profiles.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("courses_status_idx").on(t.status, t.classLevel, t.subject),
    index("courses_qualification_idx").on(t.qualificationId, t.status),
    index("courses_offering_idx").on(t.offeringId, t.status),
    check("courses_slug", sql`slug glob '[a-z0-9]*' and slug not glob '*[^a-z0-9-]*' and slug not like '-%' and slug not like '%-' and slug not like '%--%'`),
    check("courses_price", sql`price_paise >= 0`),
    check("courses_access", sql`access_days > 0`),
    check("courses_status", inList("status", COURSE_STATUSES)),
  ],
);

export const courseTeachers = sqliteTable(
  "course_teachers",
  {
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    teacherId: text("teacher_id")
      .notNull()
      .references(() => teachers.profileId, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.courseId, t.teacherId] }), index("course_teachers_teacher_idx").on(t.teacherId)],
);

export const chapters = sqliteTable(
  "chapters",
  {
    id: id(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("chapters_course_idx").on(t.courseId, t.position)],
);

export const lessons = sqliteTable(
  "lessons",
  {
    id: id(),
    chapterId: text("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    kind: text("kind", { enum: LESSON_KINDS }).notNull(),
    videoPlaybackId: text("video_playback_id"), // Cloudflare Stream video id
    notesPath: text("notes_path"), // R2 key under notes/
    body: text("body"),
    durationSec: integer("duration_sec"),
    isFreePreview: bool("is_free_preview").notNull().default(false),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("lessons_chapter_idx").on(t.chapterId, t.position), index("lessons_course_idx").on(t.courseId)],
);

export const lessonOutcomes = sqliteTable(
  "lesson_outcomes",
  {
    lessonId: text("lesson_id")
      .notNull()
      .references(() => lessons.id, { onDelete: "cascade" }),
    outcomeId: text("outcome_id")
      .notNull()
      .references(() => learningOutcomes.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.lessonId, t.outcomeId] })],
);

export const enrolments = sqliteTable(
  "enrolments",
  {
    id: id(),
    studentId: text("student_id")
      .notNull()
      .references(() => students.profileId, { onDelete: "cascade" }),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    source: text("source", { enum: ENROL_SOURCES }).notNull(),
    expiresAt: ts("expires_at"),
    /**
     * The student's batch in this course (one per course). The batch's teacher
     * is the student's teacher: their doubts, progress and grading go there.
     * Null while the course has no batch for them yet.
     */
    batchId: text("batch_id").references((): AnySQLiteColumn => batches.id, { onDelete: "set null" }),
    /** Superseded by batch_id in migration 0005 and always null since; kept because SQLite can't drop a referencing column. */
    legacyTeacherId: text("teacher_id").references(() => teachers.profileId, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("enrolments_student_course").on(t.studentId, t.courseId),
    index("enrolments_course_idx").on(t.courseId),
    index("enrolments_teacher_idx").on(t.legacyTeacherId, t.courseId),
    index("enrolments_batch_idx").on(t.batchId),
  ],
);

export const lessonProgress = sqliteTable(
  "lesson_progress",
  {
    studentId: text("student_id")
      .notNull()
      .references(() => students.profileId, { onDelete: "cascade" }),
    lessonId: text("lesson_id")
      .notNull()
      .references(() => lessons.id, { onDelete: "cascade" }),
    completed: bool("completed").notNull().default(false),
    lastPositionSec: integer("last_position_sec").notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.studentId, t.lessonId] })],
);

export const lessonSummaries = sqliteTable("lesson_summaries", {
  lessonId: text("lesson_id")
    .primaryKey()
    .references(() => lessons.id, { onDelete: "cascade" }),
  summary: text("summary").notNull(),
  sourceHash: text("source_hash").notNull(),
  generatedAt: createdAt(),
});

// Legacy lesson quizzes (the first schema). Kept for parity; new work uses assessments.
export const quizzes = sqliteTable("quizzes", {
  id: id(),
  lessonId: text("lesson_id")
    .notNull()
    .unique()
    .references(() => lessons.id, { onDelete: "cascade" }),
  passPercent: integer("pass_percent").notNull().default(40),
});

export const questions = sqliteTable("questions", {
  id: id(),
  quizId: text("quiz_id")
    .notNull()
    .references(() => quizzes.id, { onDelete: "cascade" }),
  prompt: text("prompt").notNull(),
  explanation: text("explanation"),
  marks: integer("marks").notNull().default(1),
  position: integer("position").notNull().default(0),
});

export const options = sqliteTable("options", {
  id: id(),
  questionId: text("question_id")
    .notNull()
    .references(() => questions.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  isCorrect: bool("is_correct").notNull().default(false),
  position: integer("position").notNull().default(0),
});

export const quizAttempts = sqliteTable(
  "quiz_attempts",
  {
    id: id(),
    quizId: text("quiz_id")
      .notNull()
      .references(() => quizzes.id, { onDelete: "cascade" }),
    studentId: text("student_id")
      .notNull()
      .references(() => students.profileId, { onDelete: "cascade" }),
    answers: json<Record<string, string>>("answers").notNull(),
    score: real("score").notNull(),
    maxScore: real("max_score").notNull(),
    submittedAt: createdAt(),
  },
  (t) => [index("quiz_attempts_student_idx").on(t.studentId, t.quizId)],
);

export const assignments = sqliteTable("assignments", {
  id: id(),
  lessonId: text("lesson_id")
    .notNull()
    .unique()
    .references(() => lessons.id, { onDelete: "cascade" }),
  instructions: text("instructions").notNull(),
  maxMarks: integer("max_marks").notNull().default(10),
  dueAt: ts("due_at"),
});

export const submissions = sqliteTable(
  "submissions",
  {
    id: id(),
    assignmentId: text("assignment_id")
      .notNull()
      .references(() => assignments.id, { onDelete: "cascade" }),
    studentId: text("student_id")
      .notNull()
      .references(() => students.profileId, { onDelete: "cascade" }),
    filePath: text("file_path").notNull(), // R2 key under submissions/<student>/
    marks: real("marks"),
    feedback: text("feedback"),
    gradedBy: text("graded_by").references(() => profiles.id),
    gradedAt: ts("graded_at"),
    submittedAt: createdAt(),
  },
  (t) => [uniqueIndex("submissions_assignment_student").on(t.assignmentId, t.studentId)],
);

// ───────────────────────────── Doubts ─────────────────────────────

export const doubts = sqliteTable(
  "doubts",
  {
    id: id(),
    lessonId: text("lesson_id").references(() => lessons.id, { onDelete: "cascade" }),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    studentId: text("student_id")
      .notNull()
      .references(() => students.profileId, { onDelete: "cascade" }),
    question: text("question").notNull(),
    imagePath: text("image_path"),
    status: text("status", { enum: DOUBT_STATUSES }).notNull().default("open"),
    /** The teacher the doubt is routed to: the student's assigned teacher for the course (null = awaiting one). */
    teacherId: text("teacher_id").references(() => teachers.profileId, { onDelete: "set null" }),
    /** When the student last asked or followed up without an answer since; null once answered or closed. */
    waitingSince: ts("waiting_since"),
    /*
     * The AI's first answer, from the course's Library resources only.
     * pending → working → answered | not_covered (the resources don't cover it) | unavailable
     * (AI off, out of credits or budget); approved once the teacher checks it.
     * Null when AI wasn't asked. not_covered and unavailable leave it waiting for the teacher.
     */
    aiState: text("ai_state", { enum: DOUBT_AI_STATES }),
    aiAnswer: text("ai_answer"),
    aiSources: json<AiSource[]>("ai_sources"),
    aiAt: ts("ai_at"),
    /** The teacher who approved (or corrected) the AI answer, and when. */
    aiReviewedBy: text("ai_reviewed_by").references(() => profiles.id, { onDelete: "set null" }),
    aiReviewedAt: ts("ai_reviewed_at"),
    /** The teacher changed the AI's wording before approving it. */
    aiEdited: integer("ai_edited", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("doubts_course_idx").on(t.courseId, t.status, t.createdAt),
    index("doubts_student_idx").on(t.studentId),
    index("doubts_teacher_idx").on(t.teacherId, t.status, t.waitingSince),
  ],
);

export const doubtReplies = sqliteTable(
  "doubt_replies",
  {
    id: id(),
    doubtId: text("doubt_id")
      .notNull()
      .references(() => doubts.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("doubt_replies_doubt_idx").on(t.doubtId)],
);

export const doubtAttachments = sqliteTable(
  "doubt_attachments",
  {
    id: id(),
    doubtId: text("doubt_id")
      .notNull()
      .references(() => doubts.id, { onDelete: "cascade" }),
    /** Set when the file belongs to a reply or follow-up rather than the question itself. */
    replyId: text("reply_id").references(() => doubtReplies.id, { onDelete: "cascade" }),
    storagePath: text("storage_path").notNull().unique(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    uploadedBy: text("uploaded_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [index("doubt_attachments_doubt_idx").on(t.doubtId), check("da_size", sql`size_bytes > 0`)],
);

// ───────────────────────────── Commerce ─────────────────────────────

export const coupons = sqliteTable(
  "coupons",
  {
    id: id(),
    code: text("code").notNull().unique(),
    percentOff: integer("percent_off"),
    amountOffPaise: integer("amount_off_paise"),
    validUntil: ts("valid_until"),
    maxUses: integer("max_uses"),
    usedCount: integer("used_count").notNull().default(0),
    active: bool("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    check("coupons_code_upper", sql`code = upper(code)`),
    check("coupons_one_discount", sql`(percent_off is null) <> (amount_off_paise is null)`),
    check("coupons_percent", sql`percent_off is null or percent_off between 1 and 100`),
  ],
);

export const orders = sqliteTable(
  "orders",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => profiles.id),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id),
    amountPaise: integer("amount_paise").notNull(),
    gstPaise: integer("gst_paise").notNull().default(0),
    couponId: text("coupon_id").references(() => coupons.id),
    status: text("status", { enum: ORDER_STATUSES }).notNull().default("created"),
    razorpayOrderId: text("razorpay_order_id").unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("orders_user_idx").on(t.userId, t.createdAt), check("orders_amount", sql`amount_paise >= 0`)],
);

export const payments = sqliteTable("payments", {
  id: id(),
  orderId: text("order_id")
    .notNull()
    .references(() => orders.id),
  razorpayPaymentId: text("razorpay_payment_id").notNull().unique(),
  razorpaySignature: text("razorpay_signature").notNull(),
  invoiceNo: text("invoice_no").notNull().unique(), // INV-YYYY-000001, from counters
  paidAt: createdAt(),
});

/** Replaces Postgres sequences (invoice numbers). Increment with an UPDATE … RETURNING. */
export const counters = sqliteTable("counters", {
  name: text("name").primaryKey(),
  value: integer("value").notNull().default(0),
});

/** Webhooks already handled (payment provider event ids), so a retry is a no-op. */
export const webhookEvents = sqliteTable("webhook_events", {
  id: text("id").primaryKey(), // provider:event-id
  receivedAt: createdAt(),
  /** The verified request body, processed later from the job queue. */
  payload: text("payload"),
  processedAt: ts("processed_at"),
});

/**
 * Version numbers for edge-cached content. The worker includes the "public"
 * version in its cache keys; bumping it (on any course or catalogue change)
 * makes every edge serve fresh pages. See docs/SCALING.md.
 */
export const cacheVersions = sqliteTable("cache_versions", {
  name: text("name").primaryKey(),
  version: integer("version").notNull().default(1),
});

// ───────────────────────────── Content review ─────────────────────────────

export const contentReviews = sqliteTable(
  "content_reviews",
  {
    id: id(),
    itemType: text("item_type", { enum: ["question", "diagram", "lesson", "syllabus"] }).notNull(),
    itemId: text("item_id").notNull(),
    reviewerId: text("reviewer_id")
      .notNull()
      .references(() => profiles.id),
    decision: text("decision", { enum: REVIEW_STATES }).notNull(),
    notes: text("notes").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("content_reviews_item_idx").on(t.itemType, t.itemId, t.createdAt)],
);

export const errorReports = sqliteTable(
  "error_reports",
  {
    id: id(),
    itemType: text("item_type", { enum: ["question", "diagram", "lesson", "syllabus", "page"] }).notNull(),
    itemId: text("item_id").notNull(),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    message: text("message").notNull(),
    status: text("status", { enum: ["open", "fixed", "dismissed"] }).notNull().default("open"),
    createdAt: createdAt(),
  },
  (t) => [index("error_reports_status_idx").on(t.status, t.createdAt), check("er_message", sql`length(message) between 3 and 2000`)],
);

// ───────────────────────────── Batches & assessments ─────────────────────────────

export const batches = sqliteTable(
  "batches",
  {
    id: id(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    /** Built from the course (src/lib/batch-names.ts): "IB Economics HL – Batch 1". */
    name: text("name").notNull(),
    /** 1, 2, 3… within the course; the highest taught one is the current batch new students join. */
    number: integer("number").notNull().default(0),
    /** The teacher of this batch (one of the course's teachers); null until an admin or a new course teacher takes it. */
    teacherId: text("teacher_id").references(() => teachers.profileId, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("batches_course_name").on(t.courseId, t.name), index("batches_teacher_idx").on(t.teacherId, t.courseId)],
);

export const assessments = sqliteTable(
  "assessments",
  {
    id: id(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    chapterId: text("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    batchId: text("batch_id").references(() => batches.id, { onDelete: "set null" }),
    kind: text("kind", { enum: ASSESSMENT_KINDS }).notNull(),
    title: text("title").notNull(),
    status: text("status", { enum: ASSESSMENT_STATUSES }).notNull().default("draft"),
    lessonIds: json<string[]>("lesson_ids").notNull().default([]),
    settings: json<Record<string, unknown>>("settings").notNull().default({}),
    createdBy: text("created_by").references(() => profiles.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    publishedAt: ts("published_at"),
    /** Students can start it from opensAt and must submit by closesAt (set when publishing). */
    opensAt: ts("opens_at"),
    closesAt: ts("closes_at"),
    /** Optional: minutes from when a student starts (capped by closesAt). */
    timeLimitMinutes: integer("time_limit_minutes"),
    /** Optional: each student gets this many questions, drawn at random from the whole set. */
    questionsPerStudent: integer("questions_per_student"),
    /** Set when the teacher clicks "Release results" before the quiz closes. */
    resultsReleasedAt: ts("results_released_at"),
    /** Brain Arena games it's posted as (a "mission"); empty for an ordinary quiz, test or assessment. */
    games: json<string[]>("games").notNull().default([]),
    /** Mission plays allowed per student; the best counts (null: one). */
    attemptsAllowed: integer("attempts_allowed"),
  },
  (t) => [index("assessments_course_chapter_idx").on(t.courseId, t.chapterId)],
);

/** The batches a published quiz, test or assessment is for (one or more, chosen when publishing). */
export const assessmentBatches = sqliteTable(
  "assessment_batches",
  {
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessments.id, { onDelete: "cascade" }),
    batchId: text("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "cascade" }),
    /** "Release corrected sheet" for this batch: its students see their marked answers from now on. */
    releasedAt: ts("released_at"),
  },
  (t) => [primaryKey({ columns: [t.assessmentId, t.batchId] }), index("assessment_batches_batch_idx").on(t.batchId)],
);

/**
 * One student's own paper: made when they start, with their question set and order and each
 * question's option order (shuffled per student), and the time they must submit by.
 */
export const assessmentPapers = sqliteTable(
  "assessment_papers",
  {
    id: id(),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessments.id, { onDelete: "cascade" }),
    studentId: text("student_id")
      .notNull()
      .references(() => students.profileId, { onDelete: "cascade" }),
    questionIds: json<string[]>("question_ids").notNull(),
    optionOrder: json<Record<string, string[]>>("option_order").notNull().default({}),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).default(nowMs).notNull(),
    deadlineAt: ts("deadline_at"),
  },
  (t) => [uniqueIndex("assessment_papers_one").on(t.assessmentId, t.studentId)],
);

export const assessmentQuestions = sqliteTable(
  "assessment_questions",
  {
    id: id(),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessments.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    type: text("type", { enum: ASSESSMENT_QUESTION_TYPES }).notNull(),
    difficulty: text("difficulty", { enum: QUESTION_LEVELS }).notNull().default("medium"),
    prompt: text("prompt").notNull(),
    options: json<{ id: string; label: string }[]>("options").notNull().default([]),
    answer: text("answer").notNull(), // NEVER sent to a student before results are published
    explanation: text("explanation"),
    sourceLessonId: text("source_lesson_id").references(() => lessons.id, { onDelete: "set null" }),
    marks: integer("marks").notNull().default(1),
  },
  (t) => [index("assessment_questions_order_idx").on(t.assessmentId, t.position), check("aq_marks", sql`marks > 0`)],
);

export const assessmentAttempts = sqliteTable(
  "assessment_attempts",
  {
    id: id(),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessments.id, { onDelete: "cascade" }),
    studentId: text("student_id")
      .notNull()
      .references(() => students.profileId, { onDelete: "cascade" }),
    answers: json<Record<string, string>>("answers").notNull(),
    score: real("score").notNull(), // auto-marked questions only
    maxScore: real("max_score").notNull(),
    submittedAt: createdAt(),
  },
  (t) => [uniqueIndex("assessment_attempts_one").on(t.assessmentId, t.studentId), index("assessment_attempts_student_idx").on(t.studentId)],
);

export const assessmentAttemptFiles = sqliteTable(
  "assessment_attempt_files",
  {
    id: id(),
    attemptId: text("attempt_id")
      .notNull()
      .references(() => assessmentAttempts.id, { onDelete: "cascade" }),
    storagePath: text("storage_path").notNull().unique(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("attempt_files_attempt_idx").on(t.attemptId), check("aaf_size", sql`size_bytes > 0`)],
);

export type QuestionMarks = Record<string, { marks: number; comment: string | null }>;

export const attemptAiReviews = sqliteTable("attempt_ai_reviews", {
  attemptId: text("attempt_id")
    .primaryKey()
    .references(() => assessmentAttempts.id, { onDelete: "cascade" }),
  status: text("status", { enum: AI_REVIEW_STATUSES }).notNull().default("pending"),
  marks: json<QuestionMarks>("marks").notNull().default({}),
  summary: text("summary"),
  error: text("error"),
  updatedAt: updatedAt(),
});

export const attemptGrades = sqliteTable("attempt_grades", {
  attemptId: text("attempt_id")
    .primaryKey()
    .references(() => assessmentAttempts.id, { onDelete: "cascade" }),
  questionMarks: json<QuestionMarks>("question_marks").notNull().default({}),
  finalScore: real("final_score").notNull(),
  finalMax: real("final_max").notNull(),
  teacherComment: text("teacher_comment"),
  gradedBy: text("graded_by").references(() => profiles.id, { onDelete: "set null" }),
  gradedAt: createdAt(),
  publishedAt: ts("published_at"), // null: the student can't see it yet
  /** The teacher chose "Show the corrected sheet to this student now" when confirming. */
  sheetReleasedAt: ts("sheet_released_at"),
});

// ───────────────────────────── Reviews ─────────────────────────────

export const REVIEW_STATUSES = ["pending", "approved", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/** A student's review of a course. Public only once an admin approves it. */
export const courseReviews = sqliteTable(
  "course_reviews",
  {
    id: id(),
    studentId: text("student_id")
      .notNull()
      .references(() => students.profileId, { onDelete: "cascade" }),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    body: text("body").notNull(),
    /** The student agreed to show their profile picture beside the review. */
    showPhoto: bool("show_photo").notNull().default(false),
    status: text("status", { enum: REVIEW_STATUSES }).notNull().default("pending"),
    reviewedBy: text("reviewed_by").references(() => profiles.id, { onDelete: "set null" }),
    reviewedAt: ts("reviewed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("course_reviews_one").on(t.studentId, t.courseId), index("course_reviews_status_idx").on(t.status, t.reviewedAt)],
);

/** Testimonials from past students, typed in by an admin with the student's permission. */
export const testimonials = sqliteTable(
  "testimonials",
  {
    id: id(),
    /** First name as the student wants it shown. */
    name: text("name").notNull(),
    /** What they studied, e.g. "IB Economics HL". */
    courseLabel: text("course_label").notNull(),
    /** Optional result or year, e.g. "Grade 7, May 2025". */
    detail: text("detail"),
    /** 1 to 5, half stars allowed. */
    rating: real("rating").notNull(),
    body: text("body").notNull(),
    /** The admin confirmed the student agreed to have their words shown. */
    consent: bool("consent").notNull().default(false),
    shown: bool("shown").notNull().default(true),
    createdBy: text("created_by").references(() => profiles.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("testimonials_shown_idx").on(t.shown, t.createdAt)],
);

// ───────────────────────────── AI tools & library ─────────────────────────────

export const teacherGenerations = sqliteTable(
  "teacher_generations",
  {
    id: id(),
    teacherId: text("teacher_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id").references(() => lessons.id, { onDelete: "set null" }),
    kind: text("kind", { enum: GENERATION_KINDS }).notNull(),
    input: json<Record<string, unknown>>("input").notNull().default({}),
    output: json<unknown>("output").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("teacher_generations_teacher_idx").on(t.teacherId, t.createdAt)],
);

export const resources = sqliteTable(
  "resources",
  {
    id: id(),
    title: text("title").notNull(),
    subject: text("subject").notNull(),
    grade: text("grade").notNull(),
    kind: text("kind", { enum: ["pdf", "image"] }).notNull(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    status: text("status", { enum: RESOURCE_STATUSES }).notNull().default("uploading"),
    pagesTotal: integer("pages_total"),
    pagesDone: integer("pages_done").notNull().default(0),
    chunkCount: integer("chunk_count").notNull().default(0),
    error: text("error"),
    uploadedBy: text("uploaded_by").references(() => profiles.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    processedAt: ts("processed_at"),
  },
  (t) => [
    index("resources_created_idx").on(t.createdAt),
    index("resources_subject_grade_idx").on(t.subject, t.grade),
    check("resources_title", sql`length(title) between 1 and 200`),
    check("resources_size", sql`size_bytes >= 0`),
  ],
);

/** Page text of library files. Searched through the resource_chunks_fts FTS5 table (hand-written migration). */
export const resourceChunks = sqliteTable(
  "resource_chunks",
  {
    id: id(),
    resourceId: text("resource_id")
      .notNull()
      .references(() => resources.id, { onDelete: "cascade" }),
    pageNumber: integer("page_number").notNull(),
    chunkIndex: integer("chunk_index").notNull(),
    content: text("content").notNull(),
    charCount: integer("char_count").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("resource_chunks_unique").on(t.resourceId, t.pageNumber, t.chunkIndex)],
);

export const libraryQuestions = sqliteTable(
  "library_questions",
  {
    id: id(),
    teacherId: text("teacher_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    question: text("question").notNull(),
    subject: text("subject"),
    grade: text("grade"),
    answer: json<unknown>("answer"),
    createdAt: createdAt(),
  },
  (t) => [index("library_questions_teacher_idx").on(t.teacherId, t.createdAt)],
);

// ───────────── Course resources and the AI assistant ─────────────

export const COURSE_RESOURCE_KINDS = ["pdf", "docx", "pptx", "txt"] as const;
/** What a course resource is, for labels and filtering. */
export const RESOURCE_SCOPES = ["library", "private"] as const;
export const COURSE_RESOURCE_CATEGORIES = ["textbook", "study_guide", "revision", "workbook", "exam_practice", "answers", "other"] as const;
/**
 * Files the question bank reads: a past paper's questions, its mark scheme,
 * an official MCQ paper, or a topic-wise MCQ file (usually with an answer list).
 */
export const PAPER_KINDS = ["question_paper", "mark_scheme", "mcq_paper", "topic_mcq"] as const;
export type PaperKind = (typeof PAPER_KINDS)[number];
export const AI_TOOLS = ["ask", "quiz", "test", "slides", "flashcards", "notes", "lesson_plan"] as const;
/**
 * chat: made in the course chat, not saved yet; draft: saved to its section; approved: reviewed by the
 * teacher (quizzes and tests are in the quiz builder); published: shared with students.
 */
export const AI_DRAFT_STATUSES = ["chat", "draft", "approved", "published"] as const;

/**
 * Files teachers and admins upload for one course (optionally one chapter).
 * The original is in R2 under resources/<courseId>/<id>/; its text, page by
 * page, is in course_resource_pages and (for Cloudflare AI Search) in R2
 * under ai-index/<courseId>/<id>/. The AI assistant answers only from these.
 */
export const courseResources = sqliteTable(
  "course_resources",
  {
    id: id(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    chapterId: text("chapter_id").references(() => chapters.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    kind: text("kind", { enum: COURSE_RESOURCE_KINDS }).notNull(),
    category: text("category", { enum: COURSE_RESOURCE_CATEGORIES }).notNull().default("other"),
    /** The course level key it's for (e.g. "sl", "hl"); null when it covers all of them. */
    level: text("level"),
    /*
     * Library tags. A library file serves its own course and, when tagged with
     * a subject, every course of that subject (narrowed by programme, board and
     * level when those are set), so each course's teachers get it automatically.
     */
    programmeId: text("programme_id").references(() => programmes.id, { onDelete: "set null" }),
    boardId: text("board_id").references(() => boards.id, { onDelete: "set null" }),
    subjectId: text("subject_id").references(() => subjects.id, { onDelete: "set null" }),
    /** The syllabus unit or chapter it covers, e.g. "Microeconomics"; null for the whole subject. */
    unit: text("unit"),
    /** The book it is or belongs to (textbooks, workbooks, study and revision guides); null for loose files. */
    bookTitle: text("book_title"),
    /** The lesson it covers, when it's that specific; null for a whole chapter or course. */
    lessonId: text("lesson_id").references(() => lessons.id, { onDelete: "set null" }),
    /**
     * library: an admin's upload, shared with every teacher of the course.
     * private: a teacher's own upload, seen (and used by the AI assistant) only by that teacher and admins.
     */
    scope: text("scope", { enum: RESOURCE_SCOPES }).notNull().default("library"),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    status: text("status", { enum: RESOURCE_STATUSES }).notNull().default("uploading"),
    pagesTotal: integer("pages_total"),
    pagesDone: integer("pages_done").notNull().default(0),
    error: text("error"),
    uploadedBy: text("uploaded_by").references(() => profiles.id, { onDelete: "set null" }),
    /** When the page text was last written to the AI Search folder. */
    indexedAt: ts("indexed_at"),
    /** Set for past papers, mark schemes and MCQ files: the question bank reads these. */
    paperKind: text("paper_kind", { enum: PAPER_KINDS }),
    /** When the question bank last read this file; null = not yet. */
    bankedAt: ts("banked_at"),
    /** Questions (or answers, for a mark scheme) the bank took from it. */
    bankCount: integer("bank_count").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("course_resources_course_idx").on(t.courseId, t.createdAt),
    check("cr_title", sql`length(title) between 1 and 200`),
    check("cr_category", inList("category", COURSE_RESOURCE_CATEGORIES)),
    check("cr_scope", inList("scope", RESOURCE_SCOPES)),
    index("course_resources_owner_idx").on(t.courseId, t.scope, t.uploadedBy),
    index("course_resources_subject_idx").on(t.subjectId, t.scope),
    index("course_resources_book_idx").on(t.courseId, t.bookTitle),
  ],
);

/**
 * A course resource shared with students of one batch. Students see it only
 * while `enabled`; turning it off hides it without deleting the share.
 */
export const courseResourceShares = sqliteTable(
  "course_resource_shares",
  {
    resourceId: text("resource_id")
      .notNull()
      .references(() => courseResources.id, { onDelete: "cascade" }),
    batchId: text("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "cascade" }),
    enabled: bool("enabled").notNull().default(true),
    sharedBy: text("shared_by").references(() => profiles.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.resourceId, t.batchId] }), index("course_resource_shares_batch_idx").on(t.batchId, t.enabled)],
);

/** The text of each page (PDF), slide (PPTX) or section (DOCX, TXT) of a course resource. */
export const courseResourcePages = sqliteTable(
  "course_resource_pages",
  {
    resourceId: text("resource_id")
      .notNull()
      .references(() => courseResources.id, { onDelete: "cascade" }),
    /** Copied from the resource so every search can filter on it directly. */
    courseId: text("course_id").notNull(),
    page: integer("page").notNull(),
    text: text("text").notNull(),
  },
  (t) => [primaryKey({ columns: [t.resourceId, t.page] }), index("course_resource_pages_course_idx").on(t.courseId)],
);

/** A source an AI item was built from: the resource and page, with the passage quoted. */
export type AiSource = {
  resourceId: string;
  title: string;
  page: number;
  pageLabel: string;
  quote: string;
  scope?: "library" | "private";
  /** The chapter the file is tagged with, when it has one. */
  chapter?: string | null;
};

/**
 * Everything the AI assistant makes. Always a draft the teacher edits; notes
 * and flashcards reach students only once published, quizzes and tests only
 * once saved to the quiz builder and published there.
 */
/** When someone last looked at something, for the "new" counts on badges (key e.g. "doubts", "course:<id>:resources"). */
export const seenMarks = sqliteTable(
  "seen_marks",
  {
    profileId: text("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    seenAt: integer("seen_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.key] })],
);

/** Each time an admin filled a course's chapters and lessons from its textbooks. */
export const outlineImports = sqliteTable("outline_imports", {
  id: id(),
  courseId: text("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  resourceId: text("resource_id").references(() => courseResources.id, { onDelete: "set null" }),
  bookTitle: text("book_title").notNull(),
  method: text("method", { enum: ["contents", "ai"] }).notNull(),
  chaptersAdded: integer("chapters_added").notNull().default(0),
  lessonsAdded: integer("lessons_added").notNull().default(0),
  ranBy: text("ran_by").references(() => profiles.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const aiDrafts = sqliteTable(
  "ai_drafts",
  {
    id: id(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    chapterId: text("chapter_id").references(() => chapters.id, { onDelete: "set null" }),
    createdBy: text("created_by").references(() => profiles.id, { onDelete: "set null" }),
    tool: text("tool", { enum: AI_TOOLS }).notNull(),
    title: text("title").notNull(),
    /** What the teacher asked for (topic, difficulty, count, level). */
    options: json<Record<string, unknown>>("options").notNull().default({}),
    /** The editable result; its shape depends on the tool. */
    content: json<unknown>("content").notNull(),
    sources: json<AiSource[]>("sources").notNull().default([]),
    status: text("status", { enum: AI_DRAFT_STATUSES }).notNull().default("draft"),
    publishedAt: ts("published_at"),
    /** The quiz-builder assessment a quiz or test was saved as. */
    assessmentId: text("assessment_id").references(() => assessments.id, { onDelete: "set null" }),
    /** Published notes and flashcards: only this batch sees them (null: everyone enrolled). */
    batchId: text("batch_id").references(() => batches.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("ai_drafts_course_idx").on(t.courseId, t.tool, t.createdAt)],
);

/** One AI request: who, which course and tool, and the tokens it used (for limits and the admin usage view). */
export const aiUsage = sqliteTable(
  "ai_usage",
  {
    id: id(),
    teacherId: text("teacher_id").references(() => profiles.id, { onDelete: "set null" }),
    courseId: text("course_id").references(() => courses.id, { onDelete: "set null" }),
    tool: text("tool").notNull(),
    model: text("model"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    /** Prompt-cache reads and writes (billed at a fraction / a premium of input). */
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
    /** What the request cost, in US dollars, from the model's price list. */
    costUsd: real("cost_usd").notNull().default(0),
    /** Served from the result cache: no request reached Claude and nothing was paid. */
    cached: bool("cached").notNull().default(false),
    ok: bool("ok").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("ai_usage_teacher_idx").on(t.teacherId, t.createdAt), index("ai_usage_created_idx").on(t.createdAt)],
);

/**
 * The AI budget (one row, id "default"): a monthly token budget for the whole school, default
 * request limits per teacher, and the last time Claude refused a request for lack of credits.
 */
/** AI results by request (model + prompt), so the same request is never paid for twice. Kept 30 days. */
export const CHAT_ROLES = ["teacher", "assistant"] as const;
/** text: a plain message; follow_up: a question back; draft: a result card; notice: not covered / no AI; error. */
export const CHAT_KINDS = ["text", "follow_up", "draft", "notice", "error"] as const;

/** The teacher's chat on a course page: each teacher has their own history per course. */
export const courseChatMessages = sqliteTable(
  "course_chat_messages",
  {
    id: id(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    teacherId: text("teacher_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    role: text("role", { enum: CHAT_ROLES }).notNull(),
    kind: text("kind", { enum: CHAT_KINDS }).notNull(),
    text: text("text").notNull().default(""),
    draftId: text("draft_id").references(() => aiDrafts.id, { onDelete: "set null" }),
    /** What was understood (intent, scope), for follow-ups and Regenerate. */
    data: json<Record<string, unknown>>("data").notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index("course_chat_messages_idx").on(t.courseId, t.teacherId, t.createdAt)],
);

export const aiCache = sqliteTable(
  "ai_cache",
  {
    key: text("key").primaryKey(),
    model: text("model").notNull(),
    value: text("value").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("ai_cache_created_idx").on(t.createdAt)],
);

export const aiSettings = sqliteTable("ai_settings", {
  id: text("id").primaryKey(),
  /** Input + output tokens all teachers may use in a calendar month (India time). 0 = no AI this month. */
  monthlyTokenBudget: integer("monthly_token_budget").notNull().default(2_000_000),
  /** AI requests one teacher may make in a month, unless they have their own limit. */
  teacherMonthlyRequests: integer("teacher_monthly_requests").notNull().default(300),
  /** AI requests one teacher may make in any 24 hours. */
  teacherDailyRequests: integer("teacher_daily_requests").notNull().default(10),
  /** The most the school may ever spend on AI, in US dollars (the credits bought, less a buffer). */
  totalBudgetUsd: real("total_budget_usd").notNull().default(4),
  /** The most the school may spend on AI in one day (India time), in US dollars. */
  dailyBudgetUsd: real("daily_budget_usd").notNull().default(0.5),
  /** Set when Claude says the account has no credits; cleared by the next request that works. */
  creditErrorAt: ts("credit_error_at"),
  creditErrorMessage: text("credit_error_message"),
  /** When admins were last emailed about it (at most every 6 hours). */
  alertedAt: ts("alerted_at"),
  updatedBy: text("updated_by").references(() => profiles.id, { onDelete: "set null" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).default(nowMs).notNull(),
});

/** A teacher's own monthly AI request limit, in place of the default. */
export const aiTeacherLimits = sqliteTable("ai_teacher_limits", {
  teacherId: text("teacher_id")
    .primaryKey()
    .references(() => profiles.id, { onDelete: "cascade" }),
  monthlyRequests: integer("monthly_requests").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).default(nowMs).notNull(),
});

// ───────────────────────────── Question bank (Paper maker) ─────────────────────────────

export const PAPER_QUESTION_TYPES = ["mcq", "short", "long", "data_response"] as const;
export type PaperQuestionType = (typeof PAPER_QUESTION_TYPES)[number];
/**
 * Where an answer came from: the official mark scheme, an answer list printed
 * in the file, a suggestion the import made for a teacher to check (shown
 * with *), or none yet.
 */
export const ANSWER_STATUSES = ["official", "printed", "suggested", "none"] as const;
export type AnswerStatus = (typeof ANSWER_STATUSES)[number];

/**
 * One question split out of a past paper, MCQ paper or topic-wise MCQ file,
 * with its answer when one is known. Built by the question-bank import
 * (no AI); searched with paper_questions_fts.
 */
export const paperQuestions = sqliteTable(
  "paper_questions",
  {
    id: id(),
    resourceId: text("resource_id")
      .notNull()
      .references(() => courseResources.id, { onDelete: "cascade" }),
    programmeId: text("programme_id"),
    boardId: text("board_id"),
    subjectId: text("subject_id"),
    level: text("level"),
    /** "Paper 1"; null for topic-wise files. */
    paper: text("paper"),
    /** "June 2023"; null when the file doesn't say. */
    session: text("session"),
    /** Pairs a question paper with its mark scheme: "0455_s23_12". */
    paperKey: text("paper_key"),
    /** "3(b)(ii)" as printed. */
    number: text("number").notNull(),
    position: integer("position").notNull().default(0),
    topic: text("topic"),
    marks: integer("marks").notNull().default(1),
    type: text("type", { enum: PAPER_QUESTION_TYPES }).notNull(),
    prompt: text("prompt").notNull(),
    options: json<string[]>("options").notNull().default([]),
    /** MCQ: index of the right option. */
    correct: integer("correct"),
    /** Written questions: the mark-scheme extract. */
    answer: text("answer"),
    answerStatus: text("answer_status", { enum: ANSWER_STATUSES }).notNull().default("none"),
    /** The reason for an MCQ answer (mark-scheme guidance or printed explanation). */
    explanation: text("explanation"),
    /** The mark scheme (or the file itself) the answer came from. */
    answerResourceId: text("answer_resource_id").references(() => courseResources.id, { onDelete: "set null" }),
    page: integer("page").notNull().default(1),
    createdAt: createdAt(),
  },
  (t) => [
    index("paper_questions_subject_idx").on(t.subjectId, t.programmeId, t.level, t.paper),
    index("paper_questions_resource_idx").on(t.resourceId, t.position),
    index("paper_questions_key_idx").on(t.paperKey, t.number),
    check("pq_marks", sql`marks > 0`),
  ],
);

export const BANK_IMPORT_STATUSES = ["queued", "running", "done", "failed"] as const;

/** One "Update question bank" run, for the admin page. */
export const bankImports = sqliteTable("bank_imports", {
  id: id(),
  requestedBy: text("requested_by").references(() => profiles.id, { onDelete: "set null" }),
  status: text("status", { enum: BANK_IMPORT_STATUSES }).notNull().default("queued"),
  files: integer("files").notNull().default(0),
  filesDone: integer("files_done").notNull().default(0),
  questions: integer("questions").notNull().default(0),
  answers: integer("answers").notNull().default(0),
  message: text("message"),
  createdAt: createdAt(),
  finishedAt: ts("finished_at"),
});

/** The batches a published note or flashcard set is for (one or more, or none = the whole course). */
export const aiDraftBatches = sqliteTable(
  "ai_draft_batches",
  {
    draftId: text("draft_id")
      .notNull()
      .references(() => aiDrafts.id, { onDelete: "cascade" }),
    batchId: text("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.draftId, t.batchId] }), index("ai_draft_batches_batch_idx").on(t.batchId)],
);

// ───────────────────────────── Brain Arena ─────────────────────────────

export const ARENA_MODES = ["solo", "multi", "mission", "daily", "boss"] as const;
export const ARENA_ROOM_STATUSES = ["open", "playing", "done", "closed"] as const;

/** A student's gamer profile: running totals that grow after every game. */
export const arenaPlayers = sqliteTable("arena_players", {
  profileId: text("profile_id")
    .primaryKey()
    .references(() => profiles.id, { onDelete: "cascade" }),
  /** Shown on leaderboards and in multiplayer instead of the real name. */
  gamerTag: text("gamer_tag").notNull(),
  xp: integer("xp").notNull().default(0),
  coins: integer("coins").notNull().default(0),
  totalScore: integer("total_score").notNull().default(0),
  gamesPlayed: integer("games_played").notNull().default(0),
  timePlayedMs: integer("time_played_ms").notNull().default(0),
  streak: integer("streak").notNull().default(0),
  bestStreak: integer("best_streak").notNull().default(0),
  lastPlayedDay: text("last_played_day"),
  multiWins: integer("multi_wins").notNull().default(0),
  missionsDone: integer("missions_done").notNull().default(0),
  dailiesDone: integer("dailies_done").notNull().default(0),
  bossWins: integer("boss_wins").notNull().default(0),
  perfectRounds: integer("perfect_rounds").notNull().default(0),
  avatar: json<{ body: string; face: string; hat: string; trail: string }>("avatar").notNull().default({ body: "sky", face: "smile", hat: "none", trail: "none" }),
  /** Avatar items bought with coins, as "slot:id". */
  owned: json<string[]>("owned").notNull().default([]),
  blockInvites: bool("block_invites").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** One game played: what, how well, and what it earned. Teacher missions also link their assessment. */
export const arenaSessions = sqliteTable(
  "arena_sessions",
  {
    id: id(),
    playerId: text("player_id")
      .notNull()
      .references(() => arenaPlayers.profileId, { onDelete: "cascade" }),
    gameId: text("game_id").notNull(),
    subject: text("subject").notNull(),
    level: text("level"),
    topic: text("topic"),
    mode: text("mode", { enum: ARENA_MODES }).notNull(),
    assessmentId: text("assessment_id").references(() => assessments.id, { onDelete: "set null" }),
    score: integer("score").notNull(),
    correct: integer("correct").notNull(),
    total: integer("total").notNull(),
    durationMs: integer("duration_ms").notNull(),
    xp: integer("xp").notNull(),
    coins: integer("coins").notNull(),
    won: bool("won"),
    /** The player's calendar day (YYYY-MM-DD) for streaks and the daily challenge. */
    day: text("day").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("arena_sessions_player_idx").on(t.playerId, t.createdAt), index("arena_sessions_game_idx").on(t.gameId, t.createdAt), index("arena_sessions_day_idx").on(t.day)],
);

/** Per-game totals and personal bests. */
export const arenaGameStats = sqliteTable(
  "arena_game_stats",
  {
    playerId: text("player_id")
      .notNull()
      .references(() => arenaPlayers.profileId, { onDelete: "cascade" }),
    gameId: text("game_id").notNull(),
    plays: integer("plays").notNull().default(0),
    bestScore: integer("best_score").notNull().default(0),
    totalScore: integer("total_score").notNull().default(0),
    lastPlayedAt: ts("last_played_at"),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.gameId] })],
);

/** Answers right and answered per topic: accuracy, strongest and weakest topics, mastery. */
export const arenaTopicStats = sqliteTable(
  "arena_topic_stats",
  {
    playerId: text("player_id")
      .notNull()
      .references(() => arenaPlayers.profileId, { onDelete: "cascade" }),
    topic: text("topic").notNull(),
    subject: text("subject").notNull(),
    correct: integer("correct").notNull().default(0),
    total: integer("total").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.topic] })],
);

export const arenaBadges = sqliteTable(
  "arena_badges",
  {
    playerId: text("player_id")
      .notNull()
      .references(() => arenaPlayers.profileId, { onDelete: "cascade" }),
    badgeId: text("badge_id").notNull(),
    earnedAt: integer("earned_at", { mode: "timestamp_ms" }).default(nowMs).notNull(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.badgeId] })],
);

/** The content bank every game plays (seeded, and converted from the question bank and flashcards). */
export const arenaItems = sqliteTable(
  "arena_items",
  {
    id: text("id").primaryKey(),
    subject: text("subject").notNull(),
    levels: json<string[]>("levels").notNull(),
    topic: text("topic").notNull(),
    difficulty: integer("difficulty").notNull(),
    type: text("type").notNull(),
    /** The item's own fields (question, options, answer…), as in src/lib/arena/content.ts. */
    body: json<Record<string, unknown>>("body").notNull(),
    explain: text("explain"),
    source: text("source").notNull().default("seed"),
    createdAt: createdAt(),
  },
  (t) => [index("arena_items_subject_topic_idx").on(t.subject, t.topic), index("arena_items_type_idx").on(t.type)],
);

export const arenaMeta = sqliteTable("arena_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/**
 * One play of a teacher's mission, judged on the server: the answer key for this student's
 * shuffled paper stays here and never reaches the browser.
 */
export const arenaMissionRuns = sqliteTable(
  "arena_mission_runs",
  {
    id: id(),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessments.id, { onDelete: "cascade" }),
    studentId: text("student_id")
      .notNull()
      .references(() => students.profileId, { onDelete: "cascade" }),
    gameId: text("game_id").notNull(),
    /** play key → { question id, right answer } */
    key: json<Record<string, { q: string; a: string }>>("key").notNull(),
    /** play key → the answer given (first answer counts) */
    answers: json<Record<string, string>>("answers").notNull().default({}),
    correct: integer("correct").notNull().default(0),
    total: integer("total").notNull(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).default(nowMs).notNull(),
    finishedAt: ts("finished_at"),
  },
  (t) => [index("arena_mission_runs_idx").on(t.assessmentId, t.studentId)],
);

/** A "play with a friend" invite. The live game runs in a Durable Object named by the code. */
export const arenaRooms = sqliteTable(
  "arena_rooms",
  {
    code: text("code").primaryKey(),
    hostId: text("host_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    guestId: text("guest_id").references(() => profiles.id, { onDelete: "set null" }),
    gameId: text("game_id").notNull(),
    subject: text("subject").notNull(),
    level: text("level").notNull(),
    topic: text("topic"),
    seed: integer("seed").notNull(),
    status: text("status", { enum: ARENA_ROOM_STATUSES }).notNull().default("open"),
    createdAt: createdAt(),
    expiresAt: ts("expires_at").notNull(),
  },
  (t) => [index("arena_rooms_host_idx").on(t.hostId)],
);
