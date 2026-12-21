# Security migration: Supabase RLS → server checks

D1 has no row-level security. Every rule the database used to enforce now lives
in **one module**, [`src/lib/permissions.ts`](../src/lib/permissions.ts), and
every server read or write of user data must pass through it. The rules are
proven by [`tests/permissions.test.ts`](../tests/permissions.test.ts), which runs
them against a real SQLite database built from the same migrations as D1.

**The ground rules**

1. The browser never talks to the database. Only server components, server
   actions and route handlers do, and each one calls a `can…()` check (or
   `ensure(await can…())`, which throws `Forbidden`) before touching data.
2. Writes the old schema reserved for the service role (orders, payments,
   enrolments, consent status, invoice numbers, AI reviews, webhook events)
   take **no actor**: they live in server-only data modules that no form can
   call with values a student chooses.
3. The quiz/assessment answer key is never selected into anything sent to a
   student before results are published: questions go through
   `toPaperQuestion()`, which drops `answer` and `explanation`.
4. A table with RLS on and **no** policy (deny-all) maps to "no actor-facing
   function at all": only server modules touch it.

Status column: **✓** = check written and tested; **→ 2c** = the check exists and
is tested, the data function that calls it is written when its pages move off
Supabase (Phase 2c).

## Helper functions

| Supabase function | New location | Status |
|---|---|---|
| `is_admin()` | `isAdmin(actor)` | ✓ |
| `is_staff()` | `isStaff(actor)` | ✓ |
| `app_role_of_user()` | `actor.role`, loaded from `profiles` with the session | → 2c |
| `teaches(course)` | `teaches(db, actor, courseId)` | ✓ |
| `is_enrolled(course)` (incl. expiry) | `isEnrolled(db, actor, courseId)` | ✓ |
| `in_batch(batch)` | `inBatch(db, actor, batchId)` | ✓ |
| `can_view_student(student)` | `canViewStudent(db, actor, studentId)` | ✓ |
| `can_take_assessment(a)` | `canTakeAssessment(db, actor, assessment)` | ✓ |
| `has_attempted(a)` | `hasAttempted(db, actor, id)` | ✓ |
| `results_published(a)` | `resultsPublished(db, actor, id)` | ✓ |

## Tables

| Table | Old policy | New check | Status |
|---|---|---|---|
| profiles | read own or as staff | `canReadProfile` (teacher profiles public, students only to themselves, their teachers, admin) | ✓ |
| profiles | update own | `canEditProfile` | ✓ |
| profiles | trigger `guard_role_change` | `canChangeRole` (admin only); role column never accepted from profile forms | ✓ |
| profiles | trigger `ensure_teacher_row` | done inside `promoteToTeacher()` data function | → 2c |
| students | read own or as staff / update own | `canViewStudent` / `canEditProfile` | ✓ |
| students | trigger `guard_consent_change` | consent status written only by the server consent module | → 2c |
| profile_details | read own or as staff | `canReadPersonalDetails` (= `canViewStudent`) | ✓ |
| profile_details | insert own / update own | `canEditProfile` | ✓ |
| teachers | anyone reads / admin inserts / teacher edits own | public read; `canChangeRole`; `canEditProfile` | ✓ |
| parental_consents | (no policy: server only) | server consent module | → 2c |
| courses | read published or own | `canReadCourse` | ✓ |
| courses | admin creates / admin deletes | `canCreateCourse` / `canDeleteCourse` | ✓ |
| courses | teacher or admin edits | `canEditCourse` | ✓ |
| course_teachers | read assignments / admin manages | public read / `canAssignTeachers` | ✓ |
| chapters | read with course / staff writes | `canReadCourse` / `canEditCourse` | ✓ |
| lessons | read if entitled | `canReadLesson` (enrolled, staff, or free preview of a published course) | ✓ |
| lessons, lesson_outcomes | staff writes | `canEditCourse` | ✓ |
| lesson_summaries | read with lesson | `canReadLesson` | ✓ |
| enrolments | read | `canReadEnrolment` | ✓ |
| enrolments | (no write policy: server only) | server enrolment module (admin action / payment webhook) | → 2c |
| lesson_progress | read / student writes own / updates own | `canReadStudentWork` / `canWriteOwnProgress` | ✓ |
| quizzes, questions, options | staff reads / staff writes | `canEditCourse`; students only via `get_quiz` replacement | ✓ |
| quiz_attempts | read | `canReadStudentWork` | ✓ |
| assignments | read / staff writes | `canReadCourseMaterial` / `canEditCourse` | ✓ |
| submissions | read / student submits / teacher grades | `canReadStudentWork` / `canSubmit` / `canGradeSubmission` | ✓ |
| doubts | read / enrolled student asks / staff updates status | `canReadDoubt` / `canAskDoubt` / `canUpdateDoubtStatus` | ✓ |
| doubt_replies | read / participants reply | `canReadDoubt` / `canReplyToDoubt` | ✓ |
| doubt_attachments | read with doubt / student attaches own | `canReadDoubt` / `canAttachToDoubt` | ✓ |
| batches | members read / staff manage | `canReadBatch` / `canManageBatch` | ✓ |
| batch_members | own membership / staff manage | `inBatch` / `canManageBatch` | ✓ |
| assessments | students read available / staff manage | `canReadAssessment` / `canEditCourse` | ✓ |
| assessment_questions | answer key after attempt / staff manage | `canSeeAnswerKey` + `toPaperQuestion` (key only after publish) | ✓ |
| assessment_attempts | read | `canReadAttempt` | ✓ |
| assessment_attempt_files | read with attempt / student adds own | `canReadAttempt` / `canWriteFile("attempts/<self>/…")` | ✓ |
| attempt_ai_reviews | staff read | `canGrade` | ✓ |
| attempt_grades | staff or published | `canReadGrade` | ✓ |
| coupons | admin manages | `canManageCoupons` | ✓ |
| orders, payments | read own | `canReadOrder` | ✓ |
| orders, payments, webhook_events, counters | (no write policy: server only) | server payments module, idempotent on webhook event id | → 2c |
| boards, subjects, programmes, offerings, qualifications, units, topics, concepts, learning_outcomes, sources | public read / admin writes | public read (approved only for qualifications: `canReadQualification`) / `canEditCurriculum` | ✓ |
| bank_questions, bank_question_qualifications, diagrams, diagram_qualifications | staff reads / staff writes | `canUseQuestionBank` | ✓ |
| content_reviews | staff reads / staff reviews | `canUseQuestionBank` | ✓ |
| error_reports | report / read own or staff / staff updates | `canReportError` / `canReadErrorReport` / `isStaff` | ✓ |
| resources, resource_chunks | admin manage | `canManageLibrary` | ✓ |
| library_questions | own read / admin read | `canReadLibraryQuestion` | ✓ |
| teacher_generations | own | `canUseTeacherTools` + teacher id from session | ✓ |

## Storage (Supabase buckets → R2 keys)

| Old policy | New check | Status |
|---|---|---|
| notes: entitled read / staff write | `canReadFile` / `canWriteFile` on `notes/<courseId>/…` | ✓ |
| submissions: owner or staff read / own upload | `submissions/<studentId>/…` | ✓ |
| doubts: owner or staff read / own upload | `doubts/<studentId>/…` | ✓ |
| (attempt files, already R2) | `attempts/<studentId>/…` | ✓ |
| avatars: public read / own write | `avatars/<profileId>/…` | ✓ |
| library (admin, already R2) | `library/…` | ✓ |

Files are private in R2; the server checks `canReadFile` and then returns a
short-lived signed URL.

## RPCs (security-definer functions)

| Supabase RPC | New home | Check it applies | Status |
|---|---|---|---|
| `get_quiz` | `src/lib/data/quizzes.ts` | `canReadCourseMaterial`, `toPaperQuestion` | → 2c |
| `course_syllabus` | `src/lib/data/courses.ts` | `canReadCourse` (titles only) | → 2c |
| `assessment_paper` | `src/lib/data/assessments.ts` | `canReadAssessment`, `toPaperQuestion` | → 2c |
| `submit_assessment` | same | `canTakeAssessment`, one attempt, server-side MCQ scoring | → 2c |
| `grade_attempt` / `publish_assessment_results` | same | `canGrade` | → 2c |
| `claim_ai_review` | same (server only, no actor) | — | → 2c |
| `claim_library_question` (daily limit, IST) | `src/lib/data/library.ts` | `canSearchLibrary` | → 2c |
| `search_library` | same, FTS5 `resource_chunks_fts` + bm25 | `canSearchLibrary` | → 2c |
| `user_emails` | `src/lib/data/people.ts` | `isAdmin` | → 2c |
| `promote_to_teacher` | same | `canChangeRole` | → 2c |
| `handle_new_user`, `handle_new_user_details` | Better Auth `user.create.after` hook | — | → 2c |
| `touch_updated_at` triggers | Drizzle `$onUpdate` on `updated_at` columns | — | ✓ |
