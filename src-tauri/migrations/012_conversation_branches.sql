ALTER TABLE chats ADD COLUMN parent_chat_id TEXT REFERENCES chats(id) ON DELETE SET NULL;
ALTER TABLE chats ADD COLUMN branch_message_id TEXT;
CREATE INDEX IF NOT EXISTS idx_chats_parent ON chats(parent_chat_id);
