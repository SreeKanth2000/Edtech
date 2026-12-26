-- AI cost control: dollars per request, dollar budgets (total and per day), and a cache of AI results.
ALTER TABLE `ai_usage` ADD `cost_usd` real DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `cache_read_tokens` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `cache_write_tokens` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `cached` integer DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE `ai_settings` ADD `total_budget_usd` real DEFAULT 4 NOT NULL;
--> statement-breakpoint
ALTER TABLE `ai_settings` ADD `daily_budget_usd` real DEFAULT 0.5 NOT NULL;
--> statement-breakpoint
UPDATE `ai_settings` SET `teacher_daily_requests` = 10 WHERE `teacher_daily_requests` > 10;
--> statement-breakpoint
CREATE TABLE `ai_cache` (
	`key` text PRIMARY KEY NOT NULL,
	`model` text NOT NULL,
	`value` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ai_cache_created_idx` ON `ai_cache` (`created_at`);
