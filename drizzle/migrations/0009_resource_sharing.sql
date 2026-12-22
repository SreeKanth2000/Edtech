-- Hand-edited: course_resources gains a column in place. (A table rebuild would cascade-delete its pages on D1.)
CREATE TABLE `course_resource_shares` (
	`resource_id` text NOT NULL,
	`batch_id` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`shared_by` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`resource_id`, `batch_id`),
	FOREIGN KEY (`resource_id`) REFERENCES `course_resources`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`batch_id`) REFERENCES `batches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`shared_by`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `course_resource_shares_batch_idx` ON `course_resource_shares` (`batch_id`,`enabled`);--> statement-breakpoint
ALTER TABLE `course_resources` ADD `scope` text DEFAULT 'library' NOT NULL CONSTRAINT "cr_scope" CHECK(scope in ('library', 'private'));--> statement-breakpoint
-- Files teachers uploaded so far become their own (private); admins' uploads are the course library.
UPDATE `course_resources` SET `scope` = 'private' WHERE `uploaded_by` IN (SELECT `id` FROM `profiles` WHERE `role` = 'teacher');--> statement-breakpoint
CREATE INDEX `course_resources_owner_idx` ON `course_resources` (`course_id`,`scope`,`uploaded_by`);
