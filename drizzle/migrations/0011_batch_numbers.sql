ALTER TABLE `batches` ADD `number` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
-- Number each course's batches 1, 2, 3… in the order they were made.
UPDATE `batches` SET `number` = (
  SELECT count(*) FROM `batches` b2
  WHERE b2.course_id = `batches`.course_id
    AND (b2.created_at < `batches`.created_at OR (b2.created_at = `batches`.created_at AND b2.id <= `batches`.id))
);
--> statement-breakpoint
-- Rename them after their course (the rule in src/lib/batch-names.ts).
UPDATE `batches` SET `name` = (
  SELECT coalesce(
    (
      SELECT
        CASE WHEN nb.n <= 1 AND substr(p.name, 1, length(bd.short_name)) = bd.short_name THEN bd.short_name ELSE p.name END
        || CASE WHEN nb.n > 1 THEN ' ' || bd.short_name ELSE '' END
        || ' ' || s.name
        || coalesce(
          CASE WHEN json_array_length(o.levels) > 1 AND c.level IS NOT NULL THEN
            (SELECT ' ' || json_extract(j.value, '$.label') FROM json_each(o.levels) j WHERE json_extract(j.value, '$.key') = c.level)
          END, '')
      FROM offerings o
      JOIN programmes p ON p.id = o.programme_id
      JOIN boards bd ON bd.id = o.board_id
      JOIN subjects s ON s.id = o.subject_id
      JOIN (SELECT programme_id, count(DISTINCT board_id) AS n FROM offerings WHERE active = 1 GROUP BY programme_id) nb
        ON nb.programme_id = o.programme_id
      WHERE o.id = c.offering_id
    ),
    nullif(trim(c.title), ''),
    'Course'
  ) || ' – Batch ' || `batches`.number
  FROM courses c WHERE c.id = `batches`.course_id
);
