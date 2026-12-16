CREATE TABLE IF NOT EXISTS creations (
  id TEXT PRIMARY KEY,
  chat_id TEXT,
  title TEXT NOT NULL,
  type TEXT NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS creation_versions (
  id TEXT PRIMARY KEY,
  creation_id TEXT NOT NULL,
  n INTEGER NOT NULL,
  content TEXT NOT NULL,
  message_id TEXT,
  block_idx INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_creation_versions_creation ON creation_versions(creation_id, n);
CREATE INDEX IF NOT EXISTS idx_creation_versions_message ON creation_versions(message_id);
CREATE INDEX IF NOT EXISTS idx_creations_chat ON creations(chat_id);
