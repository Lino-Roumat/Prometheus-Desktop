CREATE TABLE IF NOT EXISTS project_collections (
  project_id TEXT NOT NULL,
  collection_id TEXT NOT NULL,
  PRIMARY KEY (project_id, collection_id)
);
