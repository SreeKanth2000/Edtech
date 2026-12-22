ALTER TABLE `doubt_attachments` ADD `reply_id` text REFERENCES doubt_replies(id) ON DELETE cascade;--> statement-breakpoint
ALTER TABLE `doubts` ADD `teacher_id` text REFERENCES teachers(profile_id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `doubts` ADD `waiting_since` integer;--> statement-breakpoint
CREATE INDEX `doubts_teacher_idx` ON `doubts` (`teacher_id`,`status`,`waiting_since`);--> statement-breakpoint
ALTER TABLE `enrolments` ADD `teacher_id` text REFERENCES teachers(profile_id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `enrolments_teacher_idx` ON `enrolments` (`teacher_id`,`course_id`);--> statement-breakpoint
-- Backfill: existing enrolments go to one of the course's teachers; their doubts follow.
UPDATE `enrolments` SET `teacher_id` = (SELECT min(ct.`teacher_id`) FROM `course_teachers` ct WHERE ct.`course_id` = `enrolments`.`course_id`);--> statement-breakpoint
UPDATE `doubts` SET `teacher_id` = (SELECT e.`teacher_id` FROM `enrolments` e WHERE e.`student_id` = `doubts`.`student_id` AND e.`course_id` = `doubts`.`course_id`);--> statement-breakpoint
UPDATE `doubts` SET `waiting_since` = `created_at` WHERE `status` = 'open';
