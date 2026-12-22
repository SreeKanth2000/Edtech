-- Library tags: a tagged library file serves every course of its subject (see src/lib/resources/visibility.ts).
ALTER TABLE `course_resources` ADD `programme_id` text REFERENCES programmes(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `course_resources` ADD `board_id` text REFERENCES boards(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `course_resources` ADD `subject_id` text REFERENCES subjects(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `course_resources` ADD `unit` text;--> statement-breakpoint
CREATE INDEX `course_resources_subject_idx` ON `course_resources` (`subject_id`,`scope`);--> statement-breakpoint
-- Levels are stored as the catalogue's level keys ("sl", "hl"), not labels.
UPDATE `course_resources` SET `level` = lower(`level`) WHERE `level` IS NOT NULL;--> statement-breakpoint
-- Existing library files take their tags from their course's programme, board and subject.
UPDATE `course_resources` SET
  `programme_id` = (SELECT o.programme_id FROM courses c JOIN offerings o ON o.id = c.offering_id WHERE c.id = course_resources.course_id),
  `board_id` = (SELECT o.board_id FROM courses c JOIN offerings o ON o.id = c.offering_id WHERE c.id = course_resources.course_id),
  `subject_id` = (SELECT o.subject_id FROM courses c JOIN offerings o ON o.id = c.offering_id WHERE c.id = course_resources.course_id)
WHERE `scope` = 'library';
