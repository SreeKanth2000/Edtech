-- Hand-written. Students' reviews of a course: rating 1–5 and a short text.
-- A review is public only after an admin approves it (status 'approved').
CREATE TABLE `course_reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`student_id` text NOT NULL REFERENCES students(profile_id) ON DELETE cascade,
	`course_id` text NOT NULL REFERENCES courses(id) ON DELETE cascade,
	`rating` integer NOT NULL,
	`body` text NOT NULL,
	`show_photo` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`reviewed_by` text REFERENCES profiles(id) ON DELETE set null,
	`reviewed_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `course_reviews_one` ON `course_reviews` (`student_id`,`course_id`);
--> statement-breakpoint
CREATE INDEX `course_reviews_status_idx` ON `course_reviews` (`status`,`reviewed_at`);
