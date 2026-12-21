-- Library search: SQLite FTS5 replaces Postgres tsvector + ts_rank_cd.
-- External-content table over resource_chunks, kept in step by triggers.
-- Query (src/lib/data/library.ts): ... where resource_chunks_fts match ? order by bm25(resource_chunks_fts)
CREATE VIRTUAL TABLE `resource_chunks_fts` USING fts5(content, content='resource_chunks', content_rowid='rowid', tokenize='porter unicode61');
--> statement-breakpoint
CREATE TRIGGER `resource_chunks_ai` AFTER INSERT ON `resource_chunks` BEGIN
  INSERT INTO resource_chunks_fts(rowid, content) VALUES (new.rowid, new.content);
END;
--> statement-breakpoint
CREATE TRIGGER `resource_chunks_ad` AFTER DELETE ON `resource_chunks` BEGIN
  INSERT INTO resource_chunks_fts(resource_chunks_fts, rowid, content) VALUES ('delete', old.rowid, old.content);
END;
--> statement-breakpoint
CREATE TRIGGER `resource_chunks_au` AFTER UPDATE ON `resource_chunks` BEGIN
  INSERT INTO resource_chunks_fts(resource_chunks_fts, rowid, content) VALUES ('delete', old.rowid, old.content);
  INSERT INTO resource_chunks_fts(rowid, content) VALUES (new.rowid, new.content);
END;
