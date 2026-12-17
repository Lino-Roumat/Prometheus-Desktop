-- Additive migration: the original SQLite file and all existing conversations remain intact.
ALTER TABLE chats ADD COLUMN memory_disabled INTEGER NOT NULL DEFAULT 0 CHECK(memory_disabled IN (0,1));
ALTER TABLE messages ADD COLUMN memory_local INTEGER NOT NULL DEFAULT 0 CHECK(memory_local IN (0,1));
CREATE TABLE memories (
  scope TEXT NOT NULL CHECK(scope = 'global' OR scope LIKE 'project:%'),
  key TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('personal','preference','interest','goal','work','other')),
  value TEXT NOT NULL CHECK(length(value) BETWEEN 1 AND 240),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  source_message_id TEXT,
  explicit INTEGER NOT NULL DEFAULT 0 CHECK(explicit IN (0,1)),
  PRIMARY KEY(scope, key)
);
CREATE INDEX memories_updated ON memories(scope, updated_at DESC);
CREATE TRIGGER memory_project_deleted AFTER DELETE ON projects
BEGIN
  DELETE FROM memories WHERE scope = 'project:' || OLD.id;
END;
