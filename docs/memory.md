# Persistent memory

Prometheus stores memory in the existing local SQLite database. Migration 013 is additive: it introduces the `memories` table and two opt-out/local-command flags, without replacing existing chats, projects, settings or the database file.

## How to use it

Memory is off by default. Enable **Remember across chats** in Settings > Memory. The separate remote-model permission is also off by default.

- Say **Remember that my name is Alex**, **Can you save to persistent memory that I am 22 years old?**, or use `/remember my name is Alex`. The app confirms the actual saved facts locally without calling the selected model.
- Age is a named slot; a new age replaces the previous one in retrieval. Older recognizable named age records are retained but shadowed, and forgetting age removes them too. Multiple clearly stated facts can be saved together. Asking to save your name or age without supplying it uses only your authored statements, saved memory, or your configured display name (for name); otherwise the app asks for clarification.
- Ask **What do you remember about me?** to see saved facts for the current scope.
- `/remember hobby: chess` sets a named slot; use the same label to update it.
- `/forget hobby` deletes a matching slot; ambiguous matches are not deleted.
- `/memory list` shows up to 30 recent memories in the current scope.
- `/forget all memories` clears the current scope only.
- `/memory off` and `/memory on` set the persistent conversation-specific permission; global Settings permission still takes precedence.
- `/remember global ...`, `/forget global ...`, and `/memory list global` target global personal memory even in a project.

Local memory commands and their acknowledgments stay in the local chat history for review; they are marked so that normal inference, title generation, linked-chat context and summarization do not send them to a model. Translation of these messages is also blocked. Forgetting removes the saved memory; it does not rewrite existing chat messages. Users may delete chat messages through the existing controls.

## Architecture

- `memoryCore.ts`: deterministic extraction of short first-person user statements, normalized slots, exact forgetting, scope and permission policy, lightweight relevance ranking and bounded prompt formatting.
- `memoryStore.ts`: dependency-injected SQLite CRUD API. `list`, `candidates`, `save` (upsert), `remove`, and `clear` are available for the future Settings manager. The unique (scope,key) primary key prevents duplicate slots; a timestamp guard prevents older evidence overwriting newer values. Editing a source removes obsolete automatic memories derived from that source only.
- `memory.ts`: bridges storage, current chat/project, selected inference endpoint and commands. No background model calls. The chat lifecycle invokes it for new user messages and edits; regeneration does not learn again.
- `013_memory.sql`: stores global and project-specific records separately. Project deletion removes its memories, never global personal records. Branching/continuation inherits the conversation opt-out.

Retrieval searches only global and current project records, prefers project-specific values for matching slots, excludes source messages already in inference history, and includes at most four relevant records in an 800-character context budget (smaller for small configured contexts). General language and answer-style preferences can apply across requests. No embedding model or extra inference request is needed.

## Privacy and limitations

Only authored user text is automatically considered, not assistant responses, attached files, linked transcripts, or quoted/multiline text. Known credential patterns are rejected. This is conservative pattern matching, not full natural-language understanding: arbitrary facts, multiple concurrent goals, or nuanced contradictions should be stored in explicit named slots. There is no claim of perfect semantic deduplication.

Saved memory is stored locally in the same SQLite file as chats, not separately encrypted. Remote inference receives no additional saved-memory context unless the remote permission is enabled. Explicit Ollama cloud model tags are treated as remote. A locally configured model server could itself route requests elsewhere; Prometheus cannot inspect its internal routing. Ordinary chat history is still sent to the model the user selects, including normal statements or past answers that may mention remembered facts. Global or per-chat disabling prevents new automatic saves and retrieval, not deletion or explicit local review.

The memory manager UI is intentionally deferred. Existing Settings components and chat commands are reused without a visual redesign.

## Tests

`npm run test:unit` covers extraction, key replacement, consent, relevance, scope isolation, bounded context, deletion and an upgrade/reopen of a disposable SQLite database. `npm run test:e2e` exercises the existing app and Settings with the mock inference engine to verify opt-in, new-chat retrieval, replacement, explicit commands and conversation opt-out.
