-- Library tags (book, lesson) and AI answers on doubts. Columns are added in place (no table rebuild).
ALTER TABLE `course_resources` ADD `book_title` text;
--> statement-breakpoint
ALTER TABLE `course_resources` ADD `lesson_id` text REFERENCES lessons(id) ON DELETE set null;
--> statement-breakpoint
CREATE INDEX `course_resources_book_idx` ON `course_resources` (`course_id`,`book_title`);
--> statement-breakpoint
ALTER TABLE `doubts` ADD `ai_state` text;
--> statement-breakpoint
ALTER TABLE `doubts` ADD `ai_answer` text;
--> statement-breakpoint
ALTER TABLE `doubts` ADD `ai_sources` text;
--> statement-breakpoint
ALTER TABLE `doubts` ADD `ai_at` integer;
--> statement-breakpoint
ALTER TABLE `doubts` ADD `ai_reviewed_by` text REFERENCES profiles(id) ON DELETE set null;
--> statement-breakpoint
ALTER TABLE `doubts` ADD `ai_reviewed_at` integer;
--> statement-breakpoint
ALTER TABLE `doubts` ADD `ai_edited` integer DEFAULT false NOT NULL;
