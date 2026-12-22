-- Hand-written: adds columns in place. (A table rebuild would cascade-delete course_resource_pages on D1.)
ALTER TABLE `course_resources` ADD `category` text DEFAULT 'other' NOT NULL CONSTRAINT "cr_category" CHECK(category in ('textbook', 'study_guide', 'revision', 'workbook', 'exam_practice', 'answers', 'other'));--> statement-breakpoint
ALTER TABLE `course_resources` ADD `level` text;
