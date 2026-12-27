-- Hand-written: new columns are added in place (a table rebuild would cascade deletes on D1).
ALTER TABLE `assessments` ADD `opens_at` integer;
--> statement-breakpoint
ALTER TABLE `assessments` ADD `closes_at` integer;
--> statement-breakpoint
ALTER TABLE `assessments` ADD `time_limit_minutes` integer;
--> statement-breakpoint
ALTER TABLE `assessments` ADD `questions_per_student` integer;
--> statement-breakpoint
ALTER TABLE `assessments` ADD `results_released_at` integer;
--> statement-breakpoint
CREATE TABLE `assessment_batches` (
	`assessment_id` text NOT NULL REFERENCES assessments(id) ON DELETE cascade,
	`batch_id` text NOT NULL REFERENCES batches(id) ON DELETE cascade,
	PRIMARY KEY(`assessment_id`, `batch_id`)
);
--> statement-breakpoint
CREATE INDEX `assessment_batches_batch_idx` ON `assessment_batches` (`batch_id`);
--> statement-breakpoint
-- Quizzes already shared with one batch keep it.
INSERT INTO `assessment_batches` (`assessment_id`, `batch_id`) SELECT `id`, `batch_id` FROM `assessments` WHERE `batch_id` IS NOT NULL;
--> statement-breakpoint
CREATE TABLE `assessment_papers` (
	`id` text PRIMARY KEY NOT NULL,
	`assessment_id` text NOT NULL REFERENCES assessments(id) ON DELETE cascade,
	`student_id` text NOT NULL REFERENCES students(profile_id) ON DELETE cascade,
	`question_ids` text NOT NULL,
	`option_order` text DEFAULT '{}' NOT NULL,
	`started_at` integer NOT NULL,
	`deadline_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `assessment_papers_one` ON `assessment_papers` (`assessment_id`,`student_id`);
--> statement-breakpoint
CREATE TABLE `seen_marks` (
	`profile_id` text NOT NULL REFERENCES profiles(id) ON DELETE cascade,
	`key` text NOT NULL,
	`seen_at` integer NOT NULL,
	PRIMARY KEY(`profile_id`, `key`)
);
--> statement-breakpoint
CREATE TABLE `outline_imports` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` text NOT NULL REFERENCES courses(id) ON DELETE cascade,
	`resource_id` text REFERENCES course_resources(id) ON DELETE set null,
	`book_title` text NOT NULL,
	`method` text NOT NULL,
	`chapters_added` integer DEFAULT 0 NOT NULL,
	`lessons_added` integer DEFAULT 0 NOT NULL,
	`ran_by` text REFERENCES profiles(id) ON DELETE set null,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ai_draft_batches` (
	`draft_id` text NOT NULL REFERENCES ai_drafts(id) ON DELETE cascade,
	`batch_id` text NOT NULL REFERENCES batches(id) ON DELETE cascade,
	PRIMARY KEY(`draft_id`, `batch_id`)
);
--> statement-breakpoint
CREATE INDEX `ai_draft_batches_batch_idx` ON `ai_draft_batches` (`batch_id`);
--> statement-breakpoint
INSERT INTO `ai_draft_batches` (`draft_id`, `batch_id`) SELECT `id`, `batch_id` FROM `ai_drafts` WHERE `batch_id` IS NOT NULL;
