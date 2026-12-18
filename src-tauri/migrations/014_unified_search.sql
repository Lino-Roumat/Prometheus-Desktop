-- Derived local index; original rows remain authoritative. FTS changes participate in the source transaction.
CREATE TABLE search_entries (
  rowid INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  source_id TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  chat_id TEXT,
  collection_id TEXT,
  updated_at INTEGER NOT NULL,
  UNIQUE(kind, source_id)
);
CREATE INDEX search_entries_recent ON search_entries(updated_at DESC);
CREATE VIRTUAL TABLE search_fts USING fts5(title, body, content='search_entries', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2', prefix='2 3');
CREATE TRIGGER search_entries_ai AFTER INSERT ON search_entries BEGIN
  INSERT INTO search_fts(rowid,title,body) VALUES(new.rowid,new.title,new.body);
END;
CREATE TRIGGER search_entries_ad AFTER DELETE ON search_entries BEGIN
  INSERT INTO search_fts(search_fts,rowid,title,body) VALUES('delete',old.rowid,old.title,old.body);
END;
CREATE TRIGGER search_entries_au AFTER UPDATE OF title,body ON search_entries
WHEN old.title IS NOT new.title OR old.body IS NOT new.body BEGIN
  INSERT INTO search_fts(search_fts,rowid,title,body) VALUES('delete',old.rowid,old.title,old.body);
  INSERT INTO search_fts(rowid,title,body) VALUES(new.rowid,new.title,new.body);
END;

CREATE VIEW search_source_chat (kind,source_id,title,body,chat_id,collection_id,updated_at) AS SELECT 'chat',id,title,COALESCE(summary,''),id,NULL,updated_at FROM chats;
INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_chat;
CREATE TRIGGER search_chat_ai AFTER INSERT ON chats BEGIN
  INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_chat WHERE source_id=new.id
  ON CONFLICT(kind,source_id) DO UPDATE SET title=excluded.title,body=excluded.body,chat_id=excluded.chat_id,collection_id=excluded.collection_id,updated_at=excluded.updated_at;
  DELETE FROM search_entries WHERE kind='chat' AND source_id=new.id AND NOT EXISTS (SELECT 1 FROM search_source_chat WHERE source_id=new.id);
END;
CREATE TRIGGER search_chat_au AFTER UPDATE OF id,title,summary,updated_at ON chats BEGIN
  DELETE FROM search_entries WHERE kind='chat' AND source_id=old.id AND old.id<>new.id;
  INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_chat WHERE source_id=new.id
  ON CONFLICT(kind,source_id) DO UPDATE SET title=excluded.title,body=excluded.body,chat_id=excluded.chat_id,collection_id=excluded.collection_id,updated_at=excluded.updated_at;
  DELETE FROM search_entries WHERE kind='chat' AND source_id=new.id AND NOT EXISTS (SELECT 1 FROM search_source_chat WHERE source_id=new.id);
END;
CREATE TRIGGER search_chat_ad AFTER DELETE ON chats BEGIN
  DELETE FROM search_entries WHERE kind='chat' AND source_id=old.id;
END;

CREATE VIEW search_source_message (kind,source_id,title,body,chat_id,collection_id,updated_at) AS SELECT 'message',id,'',content,chat_id,NULL,created_at FROM messages WHERE role='user' OR (role='assistant' AND active=1);
INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_message;
CREATE TRIGGER search_message_ai AFTER INSERT ON messages BEGIN
  INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_message WHERE source_id=new.id
  ON CONFLICT(kind,source_id) DO UPDATE SET title=excluded.title,body=excluded.body,chat_id=excluded.chat_id,collection_id=excluded.collection_id,updated_at=excluded.updated_at;
  DELETE FROM search_entries WHERE kind='message' AND source_id=new.id AND NOT EXISTS (SELECT 1 FROM search_source_message WHERE source_id=new.id);
END;
CREATE TRIGGER search_message_au AFTER UPDATE OF id,chat_id,content,active,role,created_at ON messages BEGIN
  DELETE FROM search_entries WHERE kind='message' AND source_id=old.id AND old.id<>new.id;
  INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_message WHERE source_id=new.id
  ON CONFLICT(kind,source_id) DO UPDATE SET title=excluded.title,body=excluded.body,chat_id=excluded.chat_id,collection_id=excluded.collection_id,updated_at=excluded.updated_at;
  DELETE FROM search_entries WHERE kind='message' AND source_id=new.id AND NOT EXISTS (SELECT 1 FROM search_source_message WHERE source_id=new.id);
END;
CREATE TRIGGER search_message_ad AFTER DELETE ON messages BEGIN
  DELETE FROM search_entries WHERE kind='message' AND source_id=old.id;
END;

CREATE VIEW search_source_project (kind,source_id,title,body,chat_id,collection_id,updated_at) AS SELECT 'project',id,name,instructions,NULL,NULL,updated_at FROM projects;
INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_project;
CREATE TRIGGER search_project_ai AFTER INSERT ON projects BEGIN
  INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_project WHERE source_id=new.id
  ON CONFLICT(kind,source_id) DO UPDATE SET title=excluded.title,body=excluded.body,chat_id=excluded.chat_id,collection_id=excluded.collection_id,updated_at=excluded.updated_at;
  DELETE FROM search_entries WHERE kind='project' AND source_id=new.id AND NOT EXISTS (SELECT 1 FROM search_source_project WHERE source_id=new.id);
END;
CREATE TRIGGER search_project_au AFTER UPDATE OF id,name,instructions,updated_at ON projects BEGIN
  DELETE FROM search_entries WHERE kind='project' AND source_id=old.id AND old.id<>new.id;
  INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_project WHERE source_id=new.id
  ON CONFLICT(kind,source_id) DO UPDATE SET title=excluded.title,body=excluded.body,chat_id=excluded.chat_id,collection_id=excluded.collection_id,updated_at=excluded.updated_at;
  DELETE FROM search_entries WHERE kind='project' AND source_id=new.id AND NOT EXISTS (SELECT 1 FROM search_source_project WHERE source_id=new.id);
END;
CREATE TRIGGER search_project_ad AFTER DELETE ON projects BEGIN
  DELETE FROM search_entries WHERE kind='project' AND source_id=old.id;
END;

CREATE VIEW search_source_document (kind,source_id,title,body,chat_id,collection_id,updated_at) AS SELECT 'document',id,name,text,NULL,collection_id,created_at FROM documents;
INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_document;
CREATE TRIGGER search_document_ai AFTER INSERT ON documents BEGIN
  INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_document WHERE source_id=new.id
  ON CONFLICT(kind,source_id) DO UPDATE SET title=excluded.title,body=excluded.body,chat_id=excluded.chat_id,collection_id=excluded.collection_id,updated_at=excluded.updated_at;
  DELETE FROM search_entries WHERE kind='document' AND source_id=new.id AND NOT EXISTS (SELECT 1 FROM search_source_document WHERE source_id=new.id);
END;
CREATE TRIGGER search_document_au AFTER UPDATE OF id,name,text,collection_id,created_at ON documents BEGIN
  DELETE FROM search_entries WHERE kind='document' AND source_id=old.id AND old.id<>new.id;
  INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_document WHERE source_id=new.id
  ON CONFLICT(kind,source_id) DO UPDATE SET title=excluded.title,body=excluded.body,chat_id=excluded.chat_id,collection_id=excluded.collection_id,updated_at=excluded.updated_at;
  DELETE FROM search_entries WHERE kind='document' AND source_id=new.id AND NOT EXISTS (SELECT 1 FROM search_source_document WHERE source_id=new.id);
END;
CREATE TRIGGER search_document_ad AFTER DELETE ON documents BEGIN
  DELETE FROM search_entries WHERE kind='document' AND source_id=old.id;
END;

CREATE VIEW search_source_note (kind,source_id,title,body,chat_id,collection_id,updated_at) AS SELECT 'note',id,title,content,source_chat_id,NULL,updated_at FROM notes;
INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_note;
CREATE TRIGGER search_note_ai AFTER INSERT ON notes BEGIN
  INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_note WHERE source_id=new.id
  ON CONFLICT(kind,source_id) DO UPDATE SET title=excluded.title,body=excluded.body,chat_id=excluded.chat_id,collection_id=excluded.collection_id,updated_at=excluded.updated_at;
  DELETE FROM search_entries WHERE kind='note' AND source_id=new.id AND NOT EXISTS (SELECT 1 FROM search_source_note WHERE source_id=new.id);
END;
CREATE TRIGGER search_note_au AFTER UPDATE OF id,title,content,source_chat_id,updated_at ON notes BEGIN
  DELETE FROM search_entries WHERE kind='note' AND source_id=old.id AND old.id<>new.id;
  INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_note WHERE source_id=new.id
  ON CONFLICT(kind,source_id) DO UPDATE SET title=excluded.title,body=excluded.body,chat_id=excluded.chat_id,collection_id=excluded.collection_id,updated_at=excluded.updated_at;
  DELETE FROM search_entries WHERE kind='note' AND source_id=new.id AND NOT EXISTS (SELECT 1 FROM search_source_note WHERE source_id=new.id);
END;
CREATE TRIGGER search_note_ad AFTER DELETE ON notes BEGIN
  DELETE FROM search_entries WHERE kind='note' AND source_id=old.id;
END;

CREATE VIEW search_source_creation (kind,source_id,title,body,chat_id,collection_id,updated_at) AS SELECT 'creation',c.id,c.title, c.type || char(10) || v.content,c.chat_id,NULL,c.updated_at FROM creations c JOIN creation_versions v ON v.id=(SELECT id FROM creation_versions WHERE creation_id=c.id ORDER BY n DESC,id DESC LIMIT 1);
INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_creation;
CREATE TRIGGER search_creation_ai AFTER INSERT ON creations BEGIN
  INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_creation WHERE source_id=new.id
  ON CONFLICT(kind,source_id) DO UPDATE SET title=excluded.title,body=excluded.body,chat_id=excluded.chat_id,collection_id=excluded.collection_id,updated_at=excluded.updated_at;
  DELETE FROM search_entries WHERE kind='creation' AND source_id=new.id AND NOT EXISTS (SELECT 1 FROM search_source_creation WHERE source_id=new.id);
END;
CREATE TRIGGER search_creation_au AFTER UPDATE OF id,title,type,chat_id,updated_at ON creations BEGIN
  DELETE FROM search_entries WHERE kind='creation' AND source_id=old.id AND old.id<>new.id;
  INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_creation WHERE source_id=new.id
  ON CONFLICT(kind,source_id) DO UPDATE SET title=excluded.title,body=excluded.body,chat_id=excluded.chat_id,collection_id=excluded.collection_id,updated_at=excluded.updated_at;
  DELETE FROM search_entries WHERE kind='creation' AND source_id=new.id AND NOT EXISTS (SELECT 1 FROM search_source_creation WHERE source_id=new.id);
END;
CREATE TRIGGER search_creation_ad AFTER DELETE ON creations BEGIN
  DELETE FROM search_entries WHERE kind='creation' AND source_id=old.id;
END;

CREATE TRIGGER search_creation_version_ai AFTER INSERT ON creation_versions BEGIN
  INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_creation WHERE source_id=new.creation_id
  ON CONFLICT(kind,source_id) DO UPDATE SET title=excluded.title,body=excluded.body,chat_id=excluded.chat_id,collection_id=excluded.collection_id,updated_at=excluded.updated_at;
  DELETE FROM search_entries WHERE kind='creation' AND source_id=new.creation_id AND NOT EXISTS (SELECT 1 FROM search_source_creation WHERE source_id=new.creation_id);
END;
CREATE TRIGGER search_creation_version_au AFTER UPDATE OF creation_id,n,content ON creation_versions BEGIN
  INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_creation WHERE source_id=old.creation_id
  ON CONFLICT(kind,source_id) DO UPDATE SET title=excluded.title,body=excluded.body,chat_id=excluded.chat_id,collection_id=excluded.collection_id,updated_at=excluded.updated_at;
  DELETE FROM search_entries WHERE kind='creation' AND source_id=old.creation_id AND NOT EXISTS (SELECT 1 FROM search_source_creation WHERE source_id=old.creation_id);
  INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_creation WHERE source_id=new.creation_id
  ON CONFLICT(kind,source_id) DO UPDATE SET title=excluded.title,body=excluded.body,chat_id=excluded.chat_id,collection_id=excluded.collection_id,updated_at=excluded.updated_at;
  DELETE FROM search_entries WHERE kind='creation' AND source_id=new.creation_id AND NOT EXISTS (SELECT 1 FROM search_source_creation WHERE source_id=new.creation_id);
END;
CREATE TRIGGER search_creation_version_ad AFTER DELETE ON creation_versions BEGIN
  INSERT INTO search_entries (kind,source_id,title,body,chat_id,collection_id,updated_at) SELECT * FROM search_source_creation WHERE source_id=old.creation_id
  ON CONFLICT(kind,source_id) DO UPDATE SET title=excluded.title,body=excluded.body,chat_id=excluded.chat_id,collection_id=excluded.collection_id,updated_at=excluded.updated_at;
  DELETE FROM search_entries WHERE kind='creation' AND source_id=old.creation_id AND NOT EXISTS (SELECT 1 FROM search_source_creation WHERE source_id=old.creation_id);
END;

-- Optional embedding cache. No model is downloaded/run by the migration. Stale
-- vectors are invalidated in the same transaction, and regenerated on opt-in search.
CREATE TABLE search_embeddings (
  entry_id INTEGER PRIMARY KEY,
  model TEXT NOT NULL,
  vector TEXT NOT NULL
);
CREATE TRIGGER search_embedding_ad AFTER DELETE ON search_entries BEGIN
  DELETE FROM search_embeddings WHERE entry_id=old.rowid;
END;
CREATE TRIGGER search_embedding_au AFTER UPDATE OF title,body ON search_entries
WHEN old.title IS NOT new.title OR old.body IS NOT new.body BEGIN
  DELETE FROM search_embeddings WHERE entry_id=old.rowid;
END;
