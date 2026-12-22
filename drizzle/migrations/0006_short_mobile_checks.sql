-- D1 caps LIKE/GLOB patterns at 50 characters; the old mobile checks (53) made every
-- sign-up fail on Cloudflare. Rebuild profile_details with short patterns.
PRAGMA defer_foreign_keys = on;--> statement-breakpoint
CREATE TABLE `__new_profile_details` (
	`profile_id` text PRIMARY KEY NOT NULL,
	`first_name` text,
	`last_name` text,
	`mobile` text,
	`parent_mobile` text,
	`school_name` text,
	`grade` text,
	`syllabus` text,
	`city` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "pd_first" CHECK(first_name is null or length(first_name) <= 50),
	CONSTRAINT "pd_last" CHECK(last_name is null or length(last_name) <= 50),
	CONSTRAINT "pd_mobile" CHECK(mobile is null or (length(mobile) = 13 and mobile glob '+91[6-9]*' and substr(mobile, 4) not glob '*[^0-9]*')),
	CONSTRAINT "pd_parent" CHECK(parent_mobile is null or (length(parent_mobile) = 13 and parent_mobile glob '+91[6-9]*' and substr(parent_mobile, 4) not glob '*[^0-9]*')),
	CONSTRAINT "pd_school" CHECK(school_name is null or length(school_name) <= 120),
	CONSTRAINT "pd_grade" CHECK(grade is null or length(grade) <= 40),
	CONSTRAINT "pd_syllabus" CHECK(syllabus is null or syllabus in ('ibdp', 'igcse', 'a-level', 'other')),
	CONSTRAINT "pd_city" CHECK(city is null or length(city) <= 80)
);
--> statement-breakpoint
INSERT INTO `__new_profile_details`("profile_id", "first_name", "last_name", "mobile", "parent_mobile", "school_name", "grade", "syllabus", "city", "created_at", "updated_at") SELECT "profile_id", "first_name", "last_name", "mobile", "parent_mobile", "school_name", "grade", "syllabus", "city", "created_at", "updated_at" FROM `profile_details`;--> statement-breakpoint
DROP TABLE `profile_details`;--> statement-breakpoint
ALTER TABLE `__new_profile_details` RENAME TO `profile_details`;--> statement-breakpoint
PRAGMA defer_foreign_keys = off;