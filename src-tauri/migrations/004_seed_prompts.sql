INSERT OR IGNORE INTO prompts (id, title, content, created_at) VALUES
 ('seed-summarize', 'Summarize', 'Summarize the following text in 5 short bullet points, then give a one-sentence takeaway:

', 0),
 ('seed-explain', 'Explain simply', 'Explain this to me simply, as if I were a curious beginner. Use an everyday example:

', 0),
 ('seed-fix', 'Fix my writing', 'Correct the spelling and grammar of this text and make it read naturally. Keep my tone and language. Show only the corrected text:

', 0),
 ('seed-email', 'Polite email', 'Write a short, polite and clear email about the following. Give it a subject line:

', 0);
