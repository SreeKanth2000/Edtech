CREATE TABLE `bank_imports` (
	`id` text PRIMARY KEY NOT NULL,
	`requested_by` text,
	`status` text DEFAULT 'queued' NOT NULL,
	`files` integer DEFAULT 0 NOT NULL,
	`files_done` integer DEFAULT 0 NOT NULL,
	`questions` integer DEFAULT 0 NOT NULL,
	`answers` integer DEFAULT 0 NOT NULL,
	`message` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`finished_at` integer,
	FOREIGN KEY (`requested_by`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `paper_questions` (
	`id` text PRIMARY KEY NOT NULL,
	`resource_id` text NOT NULL,
	`programme_id` text,
	`board_id` text,
	`subject_id` text,
	`level` text,
	`paper` text,
	`session` text,
	`paper_key` text,
	`number` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`topic` text,
	`marks` integer DEFAULT 1 NOT NULL,
	`type` text NOT NULL,
	`prompt` text NOT NULL,
	`options` text DEFAULT '[]' NOT NULL,
	`correct` integer,
	`answer` text,
	`answer_status` text DEFAULT 'none' NOT NULL,
	`explanation` text,
	`answer_resource_id` text,
	`page` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`resource_id`) REFERENCES `course_resources`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`answer_resource_id`) REFERENCES `course_resources`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "pq_marks" CHECK(marks > 0)
);
--> statement-breakpoint
CREATE INDEX `paper_questions_subject_idx` ON `paper_questions` (`subject_id`,`programme_id`,`level`,`paper`);--> statement-breakpoint
CREATE INDEX `paper_questions_resource_idx` ON `paper_questions` (`resource_id`,`position`);--> statement-breakpoint
CREATE INDEX `paper_questions_key_idx` ON `paper_questions` (`paper_key`,`number`);--> statement-breakpoint
ALTER TABLE `course_resources` ADD `paper_kind` text;--> statement-breakpoint
ALTER TABLE `course_resources` ADD `banked_at` integer;--> statement-breakpoint
ALTER TABLE `course_resources` ADD `bank_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Full-text search over the bank: question text and topic.
CREATE VIRTUAL TABLE `paper_questions_fts` USING fts5(prompt, topic, content='paper_questions', content_rowid='rowid', tokenize='porter unicode61');
--> statement-breakpoint
CREATE TRIGGER `paper_questions_ai` AFTER INSERT ON `paper_questions` BEGIN
  INSERT INTO paper_questions_fts(rowid, prompt, topic) VALUES (new.rowid, new.prompt, coalesce(new.topic, ''));
END;
--> statement-breakpoint
CREATE TRIGGER `paper_questions_ad` AFTER DELETE ON `paper_questions` BEGIN
  INSERT INTO paper_questions_fts(paper_questions_fts, rowid, prompt, topic) VALUES ('delete', old.rowid, old.prompt, coalesce(old.topic, ''));
END;
--> statement-breakpoint
CREATE TRIGGER `paper_questions_au` AFTER UPDATE OF prompt, topic ON `paper_questions` BEGIN
  INSERT INTO paper_questions_fts(paper_questions_fts, rowid, prompt, topic) VALUES ('delete', old.rowid, old.prompt, coalesce(old.topic, ''));
  INSERT INTO paper_questions_fts(rowid, prompt, topic) VALUES (new.rowid, new.prompt, coalesce(new.topic, ''));
END;
