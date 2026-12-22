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

Status column: **✓** = check written, tested, and called by the code named.
Every Supabase client was removed in Phase 2d; no request reaches a database
except through these functions.

## Helper functions

| Supabase function | New location | Status |
|---|---|---|
| `is_admin()` | `isAdmin(actor)` | ✓ |
| `is_staff()` | `isStaff(actor)` | ✓ |
| `app_role_of_user()` | `getActor()` / `requireRole()` in `src/lib/auth.ts`: role loaded from `profiles` with the Better Auth session | ✓ |
| `teaches(course)` | `teaches(db, actor, courseId)` | ✓ |
| `is_enrolled(course)` (incl. expiry) | `isEnrolled(db, actor, courseId)` | ✓ |
| `in_batch(batch)` | `inBatch(db, actor, batchId)`: the student's live enrolment has `batch_id` = that batch | ✓ |
| (new, Dec 2026) a teacher's students | `teachesStudent(db, actor, studentId, courseId?)`: the student's enrolment is in a batch whose `teacher_id` is the actor, and the actor still teaches that course | ✓ |
| `can_view_student(student)` | `canViewStudent(db, actor, studentId)`: self, admin, or `teachesStudent` (since Dec 2026 only the teacher of the student's batch, not every teacher of the course) | ✓ |
| `can_take_assessment(a)` | `canTakeAssessment(db, actor, assessment)` | ✓ |
| `has_attempted(a)` | `hasAttempted(db, actor, id)` | ✓ |
| `results_published(a)` | `resultsPublished(db, actor, id)` | ✓ |

## Tables

| Table | Old policy | New check | Status |
|---|---|---|---|
| profiles | read own or as staff | `canReadProfile` (teacher profiles public, students only to themselves, their teachers, admin) | ✓ |
| profiles | update own | `canEditProfile` | ✓ |
| profiles | trigger `guard_role_change` | `canChangeRole` (admin only); role column never accepted from profile forms | ✓ |
| profiles | trigger `ensure_teacher_row` | `setRole()` / `promoteToTeacher()` in `src/app/admin/actions.ts` (admin only) insert the `teachers` row | ✓ |
| students | read own or as staff / update own | `canViewStudent` / `canEditProfile` | ✓ |
| students | trigger `guard_consent_change` | consent status written only by `src/app/onboarding/consent/actions.ts` | ✓ |
| profile_details | read own or as staff | `canReadPersonalDetails` (= `canViewStudent`) | ✓ |
| profile_details | insert own / update own | `canEditProfile` | ✓ |
| teachers | anyone reads / admin inserts / teacher edits own | public read; `canChangeRole`; `canEditProfile` | ✓ |
| parental_consents | (no policy: server only) | `src/app/onboarding/consent/actions.ts` (OTP hashed with `CONSENT_OTP_SECRET`) | ✓ |
| courses | read published or own | `canReadCourse` | ✓ |
| courses | admin creates / admin deletes | `canCreateCourse` / `canDeleteCourse` | ✓ |
| courses | teacher or admin edits | `canEditCourse` | ✓ |
| course_teachers | read assignments / admin manages | public read / `canAssignTeachers` | ✓ |
| chapters | read with course / staff writes | `canReadCourse` / `canEditCourse` | ✓ |
| lessons | read if entitled | `canReadLesson` (enrolled, staff, or free preview of a published course) | ✓ |
| lessons, lesson_outcomes | staff writes | `canEditCourse` | ✓ |
| lesson_summaries | read with lesson | `canReadLesson` | ✓ |
| enrolments | read | `canReadEnrolment`: the student, admins, and the teacher of the student's batch in that course | ✓ |
| enrolments | (no write policy: server only) | no browser-reachable write exists; enrolment is created by the server only (payment webhook in Phase 4, `db:set-role`-style admin tooling until then) | ✓ |
| lesson_progress | read / student writes own / updates own | `canReadStudentWork` / `canWriteOwnProgress` | ✓ |
| quizzes, questions, options | staff reads / staff writes | `canEditCourse`; students only via `get_quiz` replacement | ✓ |
| quiz_attempts | read | `canReadStudentWork` | ✓ |
| assignments | read / staff writes | `canReadCourseMaterial` / `canEditCourse` | ✓ |
| submissions | read / student submits / teacher grades | `canReadStudentWork` / `canSubmit` / `canGradeSubmission` | ✓ |
| doubts | read (asker, the teacher of their batch, admin; other teachers of the course don't see it) / enrolled student asks / assigned teacher or admin updates status | `canReadDoubt` / `canAskDoubt` / `canUpdateDoubtStatus` | ✓ |
| doubt_replies | read / asker follows up, assigned teacher or admin replies | `canReadDoubt` / `canReplyToDoubt` | ✓ |
| doubt_attachments | read with doubt / asker or assigned teacher attaches | `canReadDoubt` / `canAttachToDoubt` | ✓ |
| batches | members read / admin manages (create, rename, set teacher, move students) | `canReadBatch` / `canManageBatch` (admin only since Dec 2026) | ✓ |
| batch_members | replaced by `enrolments.batch_id` (migration 0005: one batch per enrolment) | `inBatch` | ✓ |
| assessments | students read available / staff manage | `canReadAssessment` / `canEditCourse` | ✓ |
| assessment_questions | answer key after attempt / staff manage | `canSeeAnswerKey` + `toPaperQuestion` (key only after publish) | ✓ |
| assessment_attempts | read | `canReadAttempt` (student or `canGradeStudent`); teacher result lists and grading queues filter with `taughtBy()` (`src/lib/data/roster.ts`) | ✓ |
| assessment_attempt_files | read with attempt / student adds own | `canReadAttempt` / `canWriteFile("attempts/<self>/…")` | ✓ |
| attempt_ai_reviews | staff read | `canGrade` | ✓ |
| attempt_grades | the student's batch teacher, admin, or the student once published | `canReadGrade` (`canGradeStudent`); `gradeAttempt` / `reviewAttempt` check `canGradeStudent`, `publishResults` only covers `myStudentIds` | ✓ |
| coupons | admin manages | `canManageCoupons` | ✓ |
| orders, payments | read own | `canReadOrder` | ✓ |
| orders, payments, webhook_events, counters | (no write policy: server only) | no browser-reachable write exists; the payments module (Phase 4) writes them, idempotent on webhook event id. Admin reads only (`/admin/orders`) | ✓ |
| boards, subjects, programmes, offerings, qualifications, units, topics, concepts, learning_outcomes, sources | public read / admin writes | public read (approved only for qualifications: `canReadQualification`) / `canEditCurriculum` | ✓ |
| bank_questions, bank_question_qualifications, diagrams, diagram_qualifications | staff reads / staff writes | `canUseQuestionBank` | ✓ |
| content_reviews | staff reads / staff reviews | `canUseQuestionBank` | ✓ |
| error_reports | report / read own or staff / staff updates | `canReportError` / `canReadErrorReport` / `isStaff` | ✓ |
| resources, resource_chunks | admin manage | `canManageLibrary` | ✓ |
| library_questions | own read / admin read | `canReadLibraryQuestion` | ✓ |
| teacher_generations | own | `canUseTeacherTools` + teacher id from session | ✓ (old lesson tools; the page now redirects to the course AI assistant) |
| course_resources, course_resource_pages (new) | — | Upload and search: `canManageCourseResources` (the course's teachers and admins). Which files a course can use is one SQL rule, `visibleInCourse` in `src/lib/resources/visibility.ts`: **library** files of the course itself, plus library files **tagged** with the course's subject whose programme, board and level tags match the course (an empty tag matches anything); **private** files only in their own course and only for their uploader (and admins). Each file: `canSeeCourseResource` (admins all; a teacher the library files reaching any course they teach, via `libraryReachesTeacher`, so assigning or removing a teacher grants or removes access with no extra step, plus their own private files), `canEditCourseResource` (replace, re-read, delete: admins any, teachers their own private files), `updateLibraryTags` (admins only, library files only, ids checked against the catalogue). The AI assistant, keyword search and resource lists all filter with `visibleInCourse`, and pages returned by the semantic index are re-checked against it. Tests: `tests/resource-sharing.test.ts`, `tests/library-tags.test.ts` | ✓ |
| course_resource_shares (new) | — | `canShareCourseResource` + `shareableBatchIds` (teachers their own batches, admins any batch of the course); a teacher's changes never touch other teachers' batches. Students: `canStudentOpenResource` (enrolled, not expired, their batch shared and switched on; a tagged library book can be shared into any course it reaches); `/api/resources/[id]` and `canReadFile` use it | ✓ |
| ai_drafts (new) | — | `canUseAiAssistant` to generate (the course's teachers), `canEditAiDraft` to edit, publish, delete or save to the quiz builder (course staff), `canReadPublishedAiDraft` for students: published notes and flashcards of a course they're enrolled in | ✓ |
| ai_usage (new) | — | written by the server for every request; per-teacher limit (`AI_DAILY_LIMIT_PER_TEACHER`, default 40 in 24 h); read only on `/admin/ai-usage` (`canViewAiUsage`) | ✓ |

**AI course isolation.** `searchCourse` asks Cloudflare AI Search with a
folder filter for `ai-index/<courseId>/`, drops any hit whose key names another
course, and re-reads every passage from D1 with `course_id = <courseId>` (and
`status = 'ready'`). Only those passages reach Claude. Tests in
`tests/course-ai.test.ts` cover a misbehaving index returning another course's
page, a course id that is a prefix of another, and the prompt sent to Claude.

## Storage (Supabase buckets → R2 keys)

| Old policy | New check | Status |
|---|---|---|
| notes: entitled read / staff write | `canReadFile` / `canWriteFile` on `notes/<courseId>/…` | ✓ |
| submissions: owner or staff read / own upload | `submissions/<studentId>/…` | ✓ |
| doubts: owner or staff read / own upload | `doubts/<studentId>/…` | ✓ |
| replies (new): teachers' files on doubt answers, own folder only; students read through links made after `canReadDoubt` | `replies/<teacherId>/…` | ✓ |
| (attempt files, already R2) | `attempts/<studentId>/…` | ✓ |
| avatars: public read / own write | `avatars/<profileId>/…` | ✓ |
| library (admin, already R2) | `library/…` | ✓ |
| course resources (new): the course's staff | `resources/<courseId>/…` | ✓ |
| AI Search page text (new): never served to anyone | `ai-index/<courseId>/<resourceId>/pNNNN.txt` | ✓ |

Files are private in R2; the server checks `canReadFile` and then returns a
short-lived signed URL.

## RPCs (security-definer functions)

| Supabase RPC | New home | Check it applies | Status |
|---|---|---|---|
| `get_quiz` | not called by any page yet (quizzes arrive with Stream lessons) | `canReadCourseMaterial`, `toPaperQuestion` when it ships | ✓ (no caller) |
| `course_syllabus` | `chaptersWithLessons()` in `src/lib/data/courses.ts` (titles only, never bodies) | `canReadCourse` before the call | ✓ |
| `assessment_paper` | `assessmentPaper()` in `src/lib/data/assessments.ts` | `canReadAssessment`, `toPaperQuestion` | ✓ |
| `submit_assessment` | `submitAttempt()`, same file | `canTakeAssessment`, one attempt (UNIQUE), server-side MCQ scoring | ✓ |
| `grade_attempt` / `publish_assessment_results` | `gradeAttempt()` / `publishResults()` in `src/app/teach/courses/[courseId]/assessments/actions.ts` | `teacherForCourse` (`teaches`), attempt → assessment → course scoping | ✓ |
| `claim_ai_review` | `src/lib/attempt-review.ts` (server only, atomic claim) | — | ✓ |
| `claim_library_question` (daily limit, IST) | `claimLibraryQuestion()` in `src/lib/data/library.ts` (atomic INSERT … SELECT … WHERE count < limit) | `canSearchLibrary` | ✓ |
| `search_library` | `searchLibrary()`, same file, FTS5 `resource_chunks_fts` + bm25 | `canSearchLibrary` | ✓ |
| `user_emails` | joins the Better Auth `user` table in `/admin/users` and `/admin/teachers` (admin pages only); teachers see emails only of their own students (`/teach/students`) | `requireRole("admin")` / `teaches` | ✓ |
| `promote_to_teacher` | `promoteToTeacher()` in `src/app/admin/actions.ts` | admin only; admins can't demote themselves | ✓ |
| `handle_new_user`, `handle_new_user_details` | Better Auth `user.create.after` hook → `createPeopleRows()`; sign-up details → `saveSignupDetails()` (`src/lib/auth-core/people.ts`) | — | ✓ |
| `touch_updated_at` triggers | Drizzle `$onUpdate` on `updated_at` columns | — | ✓ |
