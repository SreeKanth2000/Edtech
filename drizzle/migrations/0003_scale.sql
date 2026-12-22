CREATE TABLE `cache_versions` (
	`name` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE `webhook_events` ADD `payload` text;--> statement-breakpoint
ALTER TABLE `webhook_events` ADD `processed_at` integer;
--> statement-breakpoint
INSERT INTO `cache_versions` (`name`, `version`) VALUES ('public', 1);
