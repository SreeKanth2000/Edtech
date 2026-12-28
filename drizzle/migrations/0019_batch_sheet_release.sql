-- Hand-written: adds a column in place (a table rebuild would cascade deletes on D1).
-- "Release corrected sheet" per batch: when set, that batch's students see their marked answers.
ALTER TABLE `assessment_batches` ADD `released_at` integer;
