-- Hand-written: adds a column in place (a table rebuild would cascade deletes on D1).
-- "Show the corrected sheet to this student now": set when the teacher confirms the marks and
-- chooses Now. Without it the sheet waits for the closing time (or a batch release).
ALTER TABLE `attempt_grades` ADD `sheet_released_at` integer;
