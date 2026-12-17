-- Finalize message insertion and its associated metadata in one SQLite statement.
-- Do not rewrite or delete existing chats/messages when upgrading.
CREATE TRIGGER IF NOT EXISTS messages_after_insert
AFTER INSERT ON messages
BEGIN
  UPDATE chats SET updated_at = MAX(updated_at,
    CAST(strftime('%s', 'now') AS INTEGER) * 1000 +
    CAST(substr(strftime('%f', 'now'), 4, 3) AS INTEGER))
  WHERE id = NEW.chat_id;

  UPDATE messages SET active = 0
  WHERE NEW.role = 'assistant' AND NEW.active = 1 AND NEW.reply_to IS NOT NULL
    AND chat_id = NEW.chat_id AND role = 'assistant' AND reply_to = NEW.reply_to
    AND id <> NEW.id AND active <> 0;
END;
