CREATE TABLE `ai_drafts` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` text NOT NULL,
	`chapter_id` text,
	`created_by` text,
	`tool` text NOT NULL,
	`title` text NOT NULL,
	`options` text DEFAULT '{}' NOT NULL,
	`content` text NOT NULL,
	`sources` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` integer,
	`assessment_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`assessment_id`) REFERENCES `assessments`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ai_drafts_course_idx` ON `ai_drafts` (`course_id`,`tool`,`created_at`);--> statement-breakpoint
CREATE TABLE `ai_usage` (
	`id` text PRIMARY KEY NOT NULL,
	`teacher_id` text,
	`course_id` text,
	`tool` text NOT NULL,
	`model` text,
	`input_tokens` integer DEFAULT 0 NOT NULL,
	`output_tokens` integer DEFAULT 0 NOT NULL,
	`ok` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`teacher_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ai_usage_teacher_idx` ON `ai_usage` (`teacher_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `ai_usage_created_idx` ON `ai_usage` (`created_at`);--> statement-breakpoint
CREATE TABLE `course_resource_pages` (
	`resource_id` text NOT NULL,
	`course_id` text NOT NULL,
	`page` integer NOT NULL,
	`text` text NOT NULL,
	PRIMARY KEY(`resource_id`, `page`),
	FOREIGN KEY (`resource_id`) REFERENCES `course_resources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `course_resource_pages_course_idx` ON `course_resource_pages` (`course_id`);--> statement-breakpoint
CREATE TABLE `course_resources` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` text NOT NULL,
	`chapter_id` text,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	`file_name` text NOT NULL,
	`content_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`storage_key` text NOT NULL,
	`status` text DEFAULT 'uploading' NOT NULL,
	`pages_total` integer,
	`pages_done` integer DEFAULT 0 NOT NULL,
	`error` text,
	`uploaded_by` text,
	`indexed_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`uploaded_by`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "cr_title" CHECK(length(title) between 1 and 200)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `course_resources_storage_key_unique` ON `course_resources` (`storage_key`);--> statement-breakpoint
CREATE INDEX `course_resources_course_idx` ON `course_resources` (`course_id`,`created_at`);--> statement-breakpoint
-- Keyword search over course resource pages: the fallback when Cloudflare AI
-- Search isn't bound (local development, tests) and a second source of hits.
-- Query (src/lib/resources/search.ts): ... match ? and course_id = ? order by bm25(...)
CREATE VIRTUAL TABLE `course_resource_pages_fts` USING fts5(text, content='course_resource_pages', content_rowid='rowid', tokenize='porter unicode61');
--> statement-breakpoint
CREATE TRIGGER `course_resource_pages_ai` AFTER INSERT ON `course_resource_pages` BEGIN
  INSERT INTO course_resource_pages_fts(rowid, text) VALUES (new.rowid, new.text);
END;
--> statement-breakpoint
CREATE TRIGGER `course_resource_pages_ad` AFTER DELETE ON `course_resource_pages` BEGIN
  INSERT INTO course_resource_pages_fts(course_resource_pages_fts, rowid, text) VALUES ('delete', old.rowid, old.text);
END;
--> statement-breakpoint
CREATE TRIGGER `course_resource_pages_au` AFTER UPDATE ON `course_resource_pages` BEGIN
  INSERT INTO course_resource_pages_fts(course_resource_pages_fts, rowid, text) VALUES ('delete', old.rowid, old.text);
  INSERT INTO course_resource_pages_fts(rowid, text) VALUES (new.rowid, new.text);
END;
