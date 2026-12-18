# Persistent memory (v2)

Prometheus remembers useful things about the person across chats: name, age, where they live, job, family and pets, preferences, interests, goals and ongoing work. Everything is stored on this PC in the app's existing SQLite file (`camelai.db`).

## For the person using the app

- Memory is **on by default for models on this PC**. Remote models never see saved memories unless **Settings > Memory > Allow memory with remote models** is on.
- Just talk normally. "Hi, I'm Lino, I'm 19 and I live in Paris" is remembered.
- **Remember that …** / **Forget …** / **What do you remember about me?** in plain words go to the model, which answers normally (v0.6.14, Lino's request). Right after the reply, Prometheus saves or forgets what was asked and shows "Saved to memory: …". If the model can't produce a usable note, the app's own rules save it anyway, and if nothing could be saved it says so. `/remember`, `/forget`, `/memory list`, `/memory on|off` slash commands are still answered by the app itself.
- **Settings > Memory** lists everything Prometheus remembers (personal and per project), with search, **Add memory**, edit, pin and delete, plus **Delete all memories**. Pinned and hand-written memories are never changed by automatic notes.
- Right-click a chat in the sidebar and untick **Memory in this chat** to switch it off for that chat (or type `/memory off`).
- **Settings > Memory > How memories are saved**: *Smart* (default) also lets the model take short notes after answers; *Basic* uses only the instant rules.
- Passwords, API keys, card numbers and similar secrets are never saved.

## Architecture

Three small parts, each in its own file:

| Part | File | Job |
|---|---|---|
| Notebook | `src/lib/memoryStore.ts`, migration `015_memory_v2.sql` | Storage and the full CRUD API |
| Policy | `src/lib/memoryCore.ts` | Pure functions: rules, commands, consent, duplicates, the model note-taker's prompt and parser, recall ranking and the prompt note. No I/O, fully unit tested |
| Bridge | `src/lib/memory.ts` | Connects the policy and the store to chats, settings and the model engines |

### Saving

1. **Instant rules** (`extractMemories`) run on every new or edited user message before the answer. The message is split into clauses (greetings dropped, questions skipped) and each clause is judged on its own, so one unclear part never throws away the clear ones. Facts are stored as short third-person lines ("Name: Lino", "Lives in Paris", "Has a dog named Rex").
2. **Smart notes** (`learnWithModel`) run *after* the answer, only when the message talks about the person (`looksPersonal`) and the model is allowed to see memory. The model that is already loaded gets one short request (temperature 0, thinking off or low, same context size so Ollama doesn't reload) with the message plus up to 12 related memories, and must answer with JSON operations: `add`, `update` (by short id) or `delete`. The answer is parsed strictly (`parseExtraction`): unknown ids, secrets and malformed items are dropped; pinned or hand-written memories can't be changed by the model. The request is cancelled as soon as the person sends anything else, cut off after 2,500 characters and timed out after 60 s, so it never slows the chat. Saved facts are shown in a small notice under the composer.
3. **Plain-words requests** (`detectMemoryRequest`) are answered by the model; the system prompt tells it Prometheus saves right after. The note-taker then always runs for them (even in Basic mode), with a hint that the user explicitly asked; saved facts get source `explicit`. With a remote model that may not see memory, the note-taker gets no saved facts (it can only add), and forgetting is matched locally. Fallbacks: `resolveFacts` for remember, `matchingMemories` for forget.
4. **Slash commands** (`parseMemoryCommand`, `executeMemoryCommand`) are answered locally without a model.
5. **"What do you remember about me?"** puts the full list (`memoryList`, bounded to a quarter of the context) in the prompt instead of the short relevant note.

### Duplicates, outdated and contradictory facts

- Every memory has a **slot** (`key`, e.g. `name`, `location`, `pet:rex`). One active memory per slot per scope is enforced by a unique partial index.
- Before saving, `findDuplicate` matches the same slot, the same words, or nearly the same words (word overlap ≥ 0.75 in the same category). A match is an **update**: the old row becomes `superseded` (kept as history, up to 5 per slot) and the new row is active.
- Older evidence never overwrites newer (`updated_at` guard). Automatic model notes never overwrite pinned memories or ones the person stated explicitly.
- Forgetting deletes the memory *and* its history.

### Scopes

- `global` = personal memory, used everywhere.
- `project:<id>` = facts about one project. In a project chat, personal facts still go to `global`; only work facts (or ones the model marks `"about":"project"`) go to the project. A project value hides the personal value for the same slot inside that project. Other projects' memories are never read. Deleting a project deletes its memories (trigger).

### Recall

`relevantMemories` scores active memories against the latest user message (plus the one before, for short follow-ups) using word matching with a light stemmer and per-slot synonyms ("recipe" finds the diet, "weather" finds the city). The name, preferred language and answer style are always included when there is room; pinned memories are preferred; broad requests ("recommend…", "about me") may add at most two loosely related facts. Memories whose source message is already in the chat aren't repeated.

`memoryContext` writes them as a short bullet list. Its budget is about a tenth of the model's context in characters, between 240 and 900 characters (≈ 60 to 225 tokens), at most 6 facts. No embeddings or extra model calls are needed for recall, so it is instant on modest hardware and works the same with Ollama, llama.cpp and cloud providers.

### Consent

- `settings.memoryEnabled` (global switch, on by default; a one-time `memoryV2` settings flag turns it on for existing installs).
- `chats.memory_disabled` (per-chat switch).
- `settings.memoryAllowRemote` (remote models may see memory; also governs whether the model note-taker runs with a remote model, since it sees saved facts).
- Local means `localhost`, `127.0.0.1` or `::1` only. Ollama `…cloud` model tags count as remote.

## API (used by Settings > Memory, `src/components/MemoryManager.tsx`)

`memoryStore` (from `src/lib/memory.ts`):

- `list(scope?)`, `get(id)`, `search(text, scope?)`, `candidates(projectId)`, `stats()`
- `remember(scope, {key, category, value}, {source, messageId, chatId, timestamp})` → `added | updated | unchanged | skipped`
- `update(id, {value?, category?, pinned?, key?, scope?})` (keeps history), `setPinned(id, bool)`, `history(id)`
- `remove(id)`, `removeKey(scope, key)`, `clear(scope)`, `clearAll()`
- `exportAll()` / `importAll(data)`
- `markUsed(ids)` updates `last_used_at` / `use_count` (shown as "last used" later)

Each row: `id, scope, key, category, value, status, pinned, source (explicit|auto|model|manual), source_message_id, source_chat_id, created_at, updated_at, last_used_at, use_count, superseded_by`.

## Tests

- `npm run test:unit` → `tests/unit/memory.test.mjs`: rules on real phrasing (English and French), commands, consent, recall and budget, duplicates, the note-taker prompt and parser, and the store on a real SQLite file upgraded from version 1 (update, history, pin, edit, search, export/import, forget, project deletion, reopen).
- `npm run test:e2e` → `tests/e2e/memory.mjs`: the real app with a fake engine: on by default, multi-fact message, recall in a new chat, smart note and model update, commands, sidebar per-chat switch, Basic mode, remote consent and restart.

## Limits

- Rules cover common phrasing in English and French; Smart notes cover the rest but depend on the model's quality (small models may miss things or answer with invalid JSON, which is then ignored).
- Memory is stored in the same SQLite file as chats, not separately encrypted.
- A local model server could itself forward requests elsewhere; Prometheus can't see that.
