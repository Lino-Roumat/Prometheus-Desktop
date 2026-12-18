# Unified local search

The existing floating search dialog keeps its layout, tabs and recent-items behavior. Typed queries now go through `searchWorkspace` in `src/lib/search.ts`. The current dialog groups results with relevance order within groups; future Comet consumers can use the ranked results directly.

## Storage and lifecycle

Migration 014 adds a derived SQLite table and an FTS5 index, backfilled from the existing database in the migration. Six source types have transactional triggers for insert, update and delete. The original data remains authoritative. No existing table is dropped or rewritten. Documents use the extracted text already stored by Knowledge; creations use their latest version. Messages use visible user messages and selected assistant responses, not hidden system messages or inactive alternative responses. Notes and creations inherit their source chat's project; documents may belong to multiple projects via existing collection links. Project links and chat titles are resolved when searching, so changes do not require re-indexing children. Search does not index binary attachments, provider secrets, settings or the separate memory table.

Full-text search uses Unicode case-insensitive, accent-insensitive token prefixes and AND matching, BM25 with title weighting, bounded query size and result counts, and plain-text matching excerpts. Raw FTS operators are never accepted from users. This is word/prefix search, not arbitrary mid-word substring matching. Results contain typed source IDs, chat/collection targets and timestamps, not HTML. The database is local; index rows are removed as content is deleted (not forensic secure erasure).

## API for Comet

```ts
const { results, semantic, semanticPending } = await searchWorkspace({
  query: "camera settings",
  kinds: ["message", "document", "note"],
  projectId: "project-id",
  from: Date.UTC(2026, 0, 1),
  to: Date.now(),
  limit: 50,
});
```

All optional filters are applied before ranking/limits. Leave projectId undefined for all projects, or set it to null for unassigned content. Dates are inclusive epoch milliseconds (last updated for mutable content; created date for messages/documents). Each result has kind, id, title, snippet, chatId, collectionId, projectId, updatedAt, match and score. Documents can have several project links; projectId is null for a document itself, even when a project filter selected it. Scores represent ordered keyword relevance or semantic cosine similarity; keyword matches are shown first. For empty queries, the API returns recent non-message items. Current UI exposes the existing grouped type tabs; individual content kinds, project/date filters and semantic controls are available to the future Comet interface through this API.

## Optional semantic retrieval

Pass `semantic: { url: "http://127.0.0.1:11434", model: "nomic-embed-text" }` only after a person enables semantic search and a suitable local embedding model is installed. No embedding request occurs for default search, no model is downloaded, and non-loopback URLs and known cloud model identifiers are rejected. It uses the existing Ollama embedding command; the loopback server must itself be trusted and run the model locally.

To avoid a full expensive reindex on modest hardware, each opt-in search embeds at most 48 eligible uncached entries (12 per request), prioritizing recent content. It embeds a bounded 1,800-character excerpt per entry. Cached vectors are stored locally, one model per entry and tied to the local endpoint. Older entries become semantically searchable as indexing progresses on later opt-in requests. `semanticPending` indicates more uncached entries; keyword search always covers full text, including the rest of long documents. Edits and deletions invalidate vectors transactionally, and the cache write checks for concurrent source changes. Cached vectors are scored in small pages; a missing/offline model falls back to keyword results. Changing the embedding model builds a new cache on demand. A model replaced under the same name may require clearing the derived cache. No cloud inference request or extra chat context is used.

## Tests

`npm run test:unit` covers migration/backfill, all types, snippets, scoping, dates, version switches, literal queries, deletion, explicit semantic opt-in and cache invalidation. The browser test uses real migrated SQLite and a mock backend to check direct navigation via the unchanged search dialog. The existing CI runs the full frontend and Windows native suites.
