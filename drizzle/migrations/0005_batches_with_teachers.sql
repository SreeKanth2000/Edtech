ALTER TABLE `batches` ADD `teacher_id` text REFERENCES teachers(profile_id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `batches_teacher_idx` ON `batches` (`teacher_id`,`course_id`);--> statement-breakpoint
ALTER TABLE `enrolments` ADD `batch_id` text REFERENCES batches(id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `enrolments_batch_idx` ON `enrolments` (`batch_id`);--> statement-breakpoint
-- Existing batches get one of their course's teachers.
UPDATE `batches` SET `teacher_id` = (SELECT min(ct.`teacher_id`) FROM `course_teachers` ct WHERE ct.`course_id` = `batches`.`course_id`);--> statement-breakpoint
-- A student keeps (one of) the batches they were in for each course.
UPDATE `enrolments` SET `batch_id` = (
  SELECT min(bm.`batch_id`) FROM `batch_members` bm JOIN `batches` b ON b.`id` = bm.`batch_id`
  WHERE bm.`student_id` = `enrolments`.`student_id` AND b.`course_id` = `enrolments`.`course_id`
);--> statement-breakpoint
-- Students assigned to a teacher (migration 0004) but in no batch get a batch for that teacher.
INSERT OR IGNORE INTO `batches` (`id`, `course_id`, `name`, `teacher_id`)
SELECT lower(hex(randomblob(16))), x.`course_id`, 'Batch ' || coalesce(nullif(trim(p.`full_name`), ''), 'A'), x.`teacher_id`
FROM (SELECT DISTINCT `course_id`, `teacher_id` FROM `enrolments` WHERE `batch_id` IS NULL AND `teacher_id` IS NOT NULL) x
JOIN `profiles` p ON p.`id` = x.`teacher_id`;--> statement-breakpoint
UPDATE `enrolments` SET `batch_id` = (
  SELECT min(b.`id`) FROM `batches` b WHERE b.`course_id` = `enrolments`.`course_id` AND b.`teacher_id` = `enrolments`.`teacher_id`
) WHERE `batch_id` IS NULL AND `teacher_id` IS NOT NULL;--> statement-breakpoint
UPDATE `enrolments` SET `teacher_id` = NULL;--> statement-breakpoint
-- Unclosed doubts go to the teacher of the student's batch.
UPDATE `doubts` SET `teacher_id` = (
  SELECT b.`teacher_id` FROM `enrolments` e JOIN `batches` b ON b.`id` = e.`batch_id`
  WHERE e.`student_id` = `doubts`.`student_id` AND e.`course_id` = `doubts`.`course_id`
) WHERE `status` <> 'closed';--> statement-breakpoint
DROP TABLE `batch_members`;
