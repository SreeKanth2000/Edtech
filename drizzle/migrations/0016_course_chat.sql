-- The teacher's course chat: its history per course and teacher, and AI drafts shared with one batch.
CREATE TABLE `course_chat_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` text NOT NULL,
	`teacher_id` text NOT NULL,
	`role` text NOT NULL,
	`kind` text NOT NULL,
	`text` text DEFAULT '' NOT NULL,
	`draft_id` text,
	`data` text DEFAULT '{}' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`teacher_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`draft_id`) REFERENCES `ai_drafts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `course_chat_messages_idx` ON `course_chat_messages` (`course_id`,`teacher_id`,`created_at`);
--> statement-breakpoint
ALTER TABLE `ai_drafts` ADD `batch_id` text REFERENCES batches(id) ON DELETE set null;
