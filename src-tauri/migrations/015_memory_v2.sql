-- Memory v2: every memory gets its own id, a history of earlier values, a pin flag, where it came from and
-- when it was last used. Existing memories are copied over unchanged; chats and other tables are untouched.
DROP TRIGGER IF EXISTS memory_project_deleted;
CREATE TABLE memory_items (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK(scope = 'global' OR scope LIKE 'project:%'),
  key TEXT NOT NULL CHECK(length(key) BETWEEN 1 AND 120),
  category TEXT NOT NULL CHECK(category IN ('personal','preference','interest','goal','work','other')),
  value TEXT NOT NULL CHECK(length(value) BETWEEN 1 AND 240),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','superseded')),
  pinned INTEGER NOT NULL DEFAULT 0 CHECK(pinned IN (0,1)),
  source TEXT NOT NULL DEFAULT 'auto' CHECK(source IN ('explicit','auto','model','manual')),
  source_message_id TEXT,
  source_chat_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_used_at INTEGER,
  use_count INTEGER NOT NULL DEFAULT 0,
  superseded_by TEXT
);
INSERT INTO memory_items (id,scope,key,category,value,status,source,source_message_id,created_at,updated_at)
  SELECT lower(hex(randomblob(16))), scope, key, category, value, 'active',
         CASE WHEN explicit = 1 THEN 'explicit' ELSE 'auto' END, source_message_id, created_at, updated_at
  FROM memories;
-- Version 1 stored "age: 22" style entries as custom slots next to the real age slot. Keep only one age.
DELETE FROM memory_items WHERE key LIKE 'custom:age%' AND EXISTS (SELECT 1 FROM memory_items a WHERE a.scope = memory_items.scope AND a.key = 'age');
UPDATE memory_items SET key = 'age' WHERE key = 'custom:age'
  AND NOT EXISTS (SELECT 1 FROM memory_items a WHERE a.scope = memory_items.scope AND a.key = 'age');
DROP TABLE memories;
ALTER TABLE memory_items RENAME TO memories;
CREATE UNIQUE INDEX memories_active_slot ON memories(scope, key) WHERE status = 'active';
CREATE INDEX memories_scope_recent ON memories(scope, status, updated_at DESC);
CREATE TRIGGER memory_project_deleted AFTER DELETE ON projects
BEGIN
  DELETE FROM memories WHERE scope = 'project:' || OLD.id;
END;
