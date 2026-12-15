-- Answers saved by v0.1 did not record which question they reply to.
UPDATE messages
SET reply_to = (
  SELECT u.id FROM messages u
  WHERE u.chat_id = messages.chat_id AND u.role = 'user' AND u.created_at <= messages.created_at
  ORDER BY u.created_at DESC LIMIT 1
)
WHERE role = 'assistant' AND reply_to IS NULL;

-- Keep only the newest answer to each question visible.
UPDATE messages SET active = 0
WHERE role = 'assistant' AND reply_to IS NOT NULL AND EXISTS (
  SELECT 1 FROM messages n
  WHERE n.reply_to = messages.reply_to AND n.role = 'assistant' AND n.created_at > messages.created_at AND n.active = 1
);
