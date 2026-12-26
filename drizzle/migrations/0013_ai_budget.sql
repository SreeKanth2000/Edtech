-- AI budget: a monthly token budget, request limits per teacher, and the credit status.
CREATE TABLE `ai_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`monthly_token_budget` integer DEFAULT 2000000 NOT NULL,
	`teacher_monthly_requests` integer DEFAULT 300 NOT NULL,
	`teacher_daily_requests` integer DEFAULT 40 NOT NULL,
	`credit_error_at` integer,
	`credit_error_message` text,
	`alerted_at` integer,
	`updated_by` text,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`updated_by`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `ai_settings` (`id`) VALUES ('default');
--> statement-breakpoint
CREATE TABLE `ai_teacher_limits` (
	`teacher_id` text PRIMARY KEY NOT NULL,
	`monthly_requests` integer NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`teacher_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
