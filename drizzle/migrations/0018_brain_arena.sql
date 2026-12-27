-- Hand-written: Brain Arena. New columns on assessments are added in place (a table rebuild would cascade deletes on D1).
ALTER TABLE `assessments` ADD `games` text DEFAULT '[]' NOT NULL;
--> statement-breakpoint
ALTER TABLE `assessments` ADD `attempts_allowed` integer;
--> statement-breakpoint
CREATE TABLE `arena_players` (
	`profile_id` text PRIMARY KEY NOT NULL REFERENCES profiles(id) ON DELETE cascade,
	`gamer_tag` text NOT NULL,
	`xp` integer DEFAULT 0 NOT NULL,
	`coins` integer DEFAULT 0 NOT NULL,
	`total_score` integer DEFAULT 0 NOT NULL,
	`games_played` integer DEFAULT 0 NOT NULL,
	`time_played_ms` integer DEFAULT 0 NOT NULL,
	`streak` integer DEFAULT 0 NOT NULL,
	`best_streak` integer DEFAULT 0 NOT NULL,
	`last_played_day` text,
	`multi_wins` integer DEFAULT 0 NOT NULL,
	`missions_done` integer DEFAULT 0 NOT NULL,
	`dailies_done` integer DEFAULT 0 NOT NULL,
	`boss_wins` integer DEFAULT 0 NOT NULL,
	`perfect_rounds` integer DEFAULT 0 NOT NULL,
	`avatar` text DEFAULT '{"body":"sky","face":"smile","hat":"none","trail":"none"}' NOT NULL,
	`owned` text DEFAULT '[]' NOT NULL,
	`block_invites` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `arena_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL REFERENCES arena_players(profile_id) ON DELETE cascade,
	`game_id` text NOT NULL,
	`subject` text NOT NULL,
	`level` text,
	`topic` text,
	`mode` text NOT NULL,
	`assessment_id` text REFERENCES assessments(id) ON DELETE set null,
	`score` integer NOT NULL,
	`correct` integer NOT NULL,
	`total` integer NOT NULL,
	`duration_ms` integer NOT NULL,
	`xp` integer NOT NULL,
	`coins` integer NOT NULL,
	`won` integer,
	`day` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `arena_sessions_player_idx` ON `arena_sessions` (`player_id`,`created_at`);
--> statement-breakpoint
CREATE INDEX `arena_sessions_game_idx` ON `arena_sessions` (`game_id`,`created_at`);
--> statement-breakpoint
CREATE INDEX `arena_sessions_day_idx` ON `arena_sessions` (`day`);
--> statement-breakpoint
CREATE TABLE `arena_game_stats` (
	`player_id` text NOT NULL REFERENCES arena_players(profile_id) ON DELETE cascade,
	`game_id` text NOT NULL,
	`plays` integer DEFAULT 0 NOT NULL,
	`best_score` integer DEFAULT 0 NOT NULL,
	`total_score` integer DEFAULT 0 NOT NULL,
	`last_played_at` integer,
	PRIMARY KEY(`player_id`, `game_id`)
);
--> statement-breakpoint
CREATE TABLE `arena_topic_stats` (
	`player_id` text NOT NULL REFERENCES arena_players(profile_id) ON DELETE cascade,
	`topic` text NOT NULL,
	`subject` text NOT NULL,
	`correct` integer DEFAULT 0 NOT NULL,
	`total` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`player_id`, `topic`)
);
--> statement-breakpoint
CREATE TABLE `arena_badges` (
	`player_id` text NOT NULL REFERENCES arena_players(profile_id) ON DELETE cascade,
	`badge_id` text NOT NULL,
	`earned_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`player_id`, `badge_id`)
);
--> statement-breakpoint
CREATE TABLE `arena_items` (
	`id` text PRIMARY KEY NOT NULL,
	`subject` text NOT NULL,
	`levels` text NOT NULL,
	`topic` text NOT NULL,
	`difficulty` integer NOT NULL,
	`type` text NOT NULL,
	`body` text NOT NULL,
	`explain` text,
	`source` text DEFAULT 'seed' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `arena_items_subject_topic_idx` ON `arena_items` (`subject`,`topic`);
--> statement-breakpoint
CREATE INDEX `arena_items_type_idx` ON `arena_items` (`type`);
--> statement-breakpoint
CREATE TABLE `arena_meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `arena_mission_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`assessment_id` text NOT NULL REFERENCES assessments(id) ON DELETE cascade,
	`student_id` text NOT NULL REFERENCES students(profile_id) ON DELETE cascade,
	`game_id` text NOT NULL,
	`key` text NOT NULL,
	`answers` text DEFAULT '{}' NOT NULL,
	`correct` integer DEFAULT 0 NOT NULL,
	`total` integer NOT NULL,
	`started_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`finished_at` integer
);
--> statement-breakpoint
CREATE INDEX `arena_mission_runs_idx` ON `arena_mission_runs` (`assessment_id`,`student_id`);
--> statement-breakpoint
CREATE TABLE `arena_rooms` (
	`code` text PRIMARY KEY NOT NULL,
	`host_id` text NOT NULL REFERENCES profiles(id) ON DELETE cascade,
	`guest_id` text REFERENCES profiles(id) ON DELETE set null,
	`game_id` text NOT NULL,
	`subject` text NOT NULL,
	`level` text NOT NULL,
	`topic` text,
	`seed` integer NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `arena_rooms_host_idx` ON `arena_rooms` (`host_id`);
