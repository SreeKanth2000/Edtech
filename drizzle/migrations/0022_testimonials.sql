-- Hand-written. Testimonials from past students that an admin types in (students
-- taught before the site, who gave their words with permission). Shown on the
-- homepage beside approved course reviews, marked "Past student".
CREATE TABLE `testimonials` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`course_label` text NOT NULL,
	`detail` text,
	`rating` real NOT NULL,
	`body` text NOT NULL,
	`consent` integer DEFAULT 0 NOT NULL,
	`shown` integer DEFAULT 1 NOT NULL,
	`created_by` text REFERENCES profiles(id) ON DELETE set null,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `testimonials_shown_idx` ON `testimonials` (`shown`,`created_at`);
