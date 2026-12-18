import Database from "@tauri-apps/plugin-sql";
import type { Chat, Folder, Message, Note, Project, SavedPrompt, Settings } from "./types";
import { DEFAULT_SETTINGS } from "./types";
import { companionOf } from "./companions";

let dbPromise: Promise<Database> | null = null;
export function db() {
  // File name kept from the app's first name (CamelAi) so existing chats carry over.
  if (!dbPromise) {
    dbPromise = Database.load("sqlite:camelai.db").catch((error) => {
      dbPromise = null; // a temporary startup error must not poison future attempts
      throw error;
    });
  }
  return dbPromise;
}

export const uid = () => crypto.randomUUID();
export const now = () => Date.now();

// ---------- settings ----------
const familyIdIsBlockland = (id: string) => id === "blockland" || id.startsWith("blockland");

export async function loadSettings(): Promise<Settings> {
  const rows = await (await db()).select<{ key: string; value: string }[]>("SELECT key, value FROM settings");
  const s: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    try {
      s[r.key] = JSON.parse(r.value);
    } catch {
      /* ignore bad value */
    }
  }
  if (!rows.some((r) => r.key === "themeId")) {
    const old = rows.find((r) => r.key === "theme");
    let t = "dark";
    try { t = old ? JSON.parse(old.value) : "dark"; } catch { /* keep dark */ }
    s.themeId = t === "light" ? "daylight" : t === "system" ? "system" : "ember";
    if (!rows.some((r) => r.key === "accent")) s.accent = "theme";
  }
  // v0.3.3: each theme now has a dark and a light version. Keep an older saved choice looking the same.
  if (!rows.some((r) => r.key === "colorMode")) {
    const old = String(s.themeId);
    s.colorMode = old === "system" ? "system" : old === "daylight" || old === "orchid" ? "light" : "dark";
  }
  // v0.4.4: icon style is its own choice. People already on Blockland keep the pixel icons they had.
  if (!rows.some((r) => r.key === "iconStyle")) s.iconStyle = rows.some((r) => r.key === "clayMigrated") && familyIdIsBlockland(String(s.themeId)) ? "pixel" : "line";
  // v0.4.3: the Clay look becomes everyone's starting point once. They can switch back in Settings.
  if (!rows.some((r) => r.key === "clayMigrated")) {
    s.themeId = "clay";
    await saveSettings({ themeId: "clay", clayMigrated: true } as unknown as Settings);
  }
  // v0.5.6: the accent list became the Clay set. Old picks map to their closest new colour; the old bright orange
  // becomes the theme's own accent (Clay terracotta), which is what the Clay design asks for.
  if (!rows.some((r) => r.key === "accentV2")) {
    const map: Record<string, string> = { ember: "theme", sky: "teal", emerald: "moss", violet: "violet", rose: "theme", theme: "theme" };
    s.accent = map[String(s.accent)] ?? "theme";
    await saveSettings({ accent: s.accent, accentV2: true } as unknown as Settings);
  }
  // Memory v2 (Lino, Dec 2026): memory is on by default for models on this PC. Turn it on once for everyone;
  // remote models still need their own permission, and people can switch it off again in Settings > Memory.
  if (!rows.some((r) => r.key === "memoryV2")) {
    s.memoryEnabled = true;
    await saveSettings({ memoryEnabled: true, memoryV2: true } as unknown as Settings);
  }
  // Comet design: the Comet look becomes everyone's starting point once, with the default theme accent so the
  // companion's colour shows. Like the Clay move, people can switch back in Settings > Appearance.
  if (!rows.some((r) => r.key === "cometMigrated")) {
    s.themeId = "comet";
    s.accent = "theme";
    s.sidebarWidth = 256;
    s.appIcon = "spark";
    await saveSettings({ themeId: "comet", accent: "theme", sidebarWidth: 256, appIcon: "spark", cometMigrated: true } as unknown as Settings);
  }
  // v0.6.17: people who already set up a SearXNG server keep using it; everyone else starts on Tavily.
  if (!rows.some((r) => r.key === "webSearchService")) s.webSearchService = (s.webSearchUrl as string | undefined)?.trim() ? "searxng" : "tavily";
  // v0.5.13: llama.cpp launch settings, filled in with defaults for anything not saved yet
  s.llamacpp = { ...DEFAULT_SETTINGS.llamacpp, ...((s.llamacpp as object) ?? {}) };
  s.themeId = "comet";
  s.accent = "theme";
  // Dec 2026 companion rework: older companions (Violet, Ember, Volt, Frost, Bloom, Luna) move to the closest new one.
  s.companion = companionOf(s.companion as string | undefined).id;
  // Spark is the permanent brand, replacing any previous icon choice.
  if (s.appIcon !== "spark") await saveSettingsPatch({ appIcon: "spark" });
  s.appIcon = "spark";
  return s as unknown as Settings;
}

export async function saveSettingsPatch(patch: Partial<Settings>) {
  await saveSettings(patch as Settings);
}

export async function saveSettings(s: Settings) {
  const d = await db();
  for (const [k, v] of Object.entries(s)) {
    await d.execute(
      "INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [k, JSON.stringify(v)],
    );
  }
}

// ---------- projects ----------
export async function listProjects(): Promise<Project[]> {
  return (await db()).select<Project[]>("SELECT * FROM projects ORDER BY name COLLATE NOCASE");
}

export async function createProject(name: string, instructions = "", model: string | null = null): Promise<Project> {
  const p: Project = { id: uid(), name, instructions, model, icon: null, created_at: now(), updated_at: now() };
  await (await db()).execute(
    "INSERT INTO projects (id, name, instructions, model, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6)",
    [p.id, p.name, p.instructions, p.model, p.created_at, p.updated_at],
  );
  return p;
}

export async function updateProject(p: Project) {
  await (await db()).execute(
    "UPDATE projects SET name=$1, instructions=$2, model=$3, icon=$4, updated_at=$5 WHERE id=$6",
    [p.name, p.instructions, p.model, p.icon ?? null, now(), p.id],
  );
}

export async function deleteProject(id: string) {
  const d = await db();
  await d.execute("UPDATE chats SET project_id = NULL WHERE project_id = $1", [id]);
  await d.execute("DELETE FROM projects WHERE id = $1", [id]);
}

// ---------- chats ----------
export async function listChats(): Promise<Chat[]> {
  return (await db()).select<Chat[]>("SELECT * FROM chats ORDER BY pinned DESC, updated_at DESC");
}

export async function getChat(id: string): Promise<Chat | null> {
  return (await (await db()).select<Chat[]>("SELECT * FROM chats WHERE id=$1", [id]))[0] ?? null;
}

export async function createChat(projectId: string | null, model: string | null): Promise<Chat> {
  const c: Chat = {
    id: uid(),
    project_id: projectId,
    title: "New chat",
    model,
    pinned: 0,
    created_at: now(),
    updated_at: now(),
    summary: null,
    folder_id: null,
    icon: null,
    collections: null,
    memory_disabled: 0,
  };
  await (await db()).execute(
    "INSERT INTO chats (id, project_id, title, model, pinned, created_at, updated_at, summary) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
    [c.id, c.project_id, c.title, c.model, c.pinned, c.created_at, c.updated_at, c.summary],
  );
  return c;
}

export async function updateChat(c: Pick<Chat, "id"> & Partial<Chat>) {
  const fields: string[] = [];
  const values: unknown[] = [];
  for (const k of ["title", "model", "pinned", "project_id", "summary", "folder_id", "icon", "collections", "memory_disabled"] as const) {
    if (k in c) {
      values.push(c[k]);
      fields.push(`${k} = $${values.length}`);
    }
  }
  values.push(now());
  fields.push(`updated_at = $${values.length}`);
  values.push(c.id);
  await (await db()).execute(`UPDATE chats SET ${fields.join(", ")} WHERE id = $${values.length}`, values);
}

/** Never let a delayed generated title overwrite a title the person chose. */
export async function renameChatIfUnchanged(id: string, expected: string, title: string) {
  const result = await (await db()).execute("UPDATE chats SET title = $1 WHERE id = $2 AND title = $3", [title, id, expected]);
  return result.rowsAffected > 0;
}

export async function deleteChat(id: string) {
  const d = await db();
  await d.execute("DELETE FROM messages WHERE chat_id = $1", [id]);
  await d.execute("DELETE FROM chats WHERE id = $1", [id]);
}

export async function searchChats(q: string): Promise<string[]> {
  const like = `%${q}%`;
  const rows = await (await db()).select<{ id: string }[]>(
    "SELECT DISTINCT c.id FROM chats c LEFT JOIN messages m ON m.chat_id = c.id WHERE c.title LIKE $1 OR m.content LIKE $1",
    [like],
  );
  return rows.map((r) => r.id);
}

// ---------- messages ----------
export async function listMessages(chatId: string): Promise<Message[]> {
  return (await db()).select<Message[]>("SELECT * FROM messages WHERE chat_id = $1 ORDER BY created_at, rowid", [chatId]);
}

const MSG_COLS = [
  "id", "chat_id", "role", "content", "thinking", "model", "error", "tokens_per_sec", "created_at",
  "prompt_tokens", "output_tokens", "ttft_ms", "total_ms", "thinking_ms", "translation", "translation_lang", "reply_to", "active", "attachments", "sources", "memory_local",
] as const;

export async function insertMessage(m: Message) {
  const d = await db();
  await d.execute(
    `INSERT INTO messages (${MSG_COLS.join(",")}) VALUES (${MSG_COLS.map((_, i) => "$" + (i + 1)).join(",")})`,
    MSG_COLS.map((k) => k === "memory_local" ? m.memory_local ?? 0 : m[k] ?? null),
  );
  // The insertion trigger updates chat recency and activates the new answer atomically.
}

/** Makes one answer version the visible one among the answers to the same question. */
export async function setActiveVersion(chatId: string, replyTo: string, messageId: string) {
  const d = await db();
  await d.execute(`UPDATE messages SET active = CASE WHEN id = $3 THEN 1 ELSE 0 END
     WHERE chat_id = $1 AND reply_to = $2 AND role = 'assistant'
       AND EXISTS (SELECT 1 FROM messages WHERE id = $3 AND chat_id = $1 AND reply_to = $2 AND role = 'assistant')`, [chatId, replyTo, messageId]);
}

export async function setTranslation(id: string, translation: string | null, lang: string | null) {
  await (await db()).execute("UPDATE messages SET translation = $1, translation_lang = $2 WHERE id = $3", [translation, lang, id]);
}

export async function deleteMessage(id: string) {
  await (await db()).execute("DELETE FROM messages WHERE id = $1", [id]);
}

/** Keep the edited question and older answer versions, removing only the later turns. */
export async function editMessage(id: string, chatId: string, content: string, removed: string[]) {
  const d = await db();
  await d.execute("UPDATE messages SET content = $1 WHERE id = $2 AND chat_id = $3", [content, id, chatId]);
  if (removed.length) await d.execute("DELETE FROM messages WHERE chat_id = $1 AND id IN (SELECT value FROM json_each($2))", [chatId, JSON.stringify(removed)]);
}

// ---------- notes ----------
export async function listNotes(): Promise<Note[]> {
  return (await db()).select<Note[]>("SELECT * FROM notes ORDER BY updated_at DESC");
}

export async function saveNote(n: Omit<Note, "created_at" | "updated_at"> & { created_at?: number }) {
  const t = now();
  await (await db()).execute(
    `INSERT INTO notes (id, title, content, source_chat_id, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT(id) DO UPDATE SET title = excluded.title, content = excluded.content, updated_at = excluded.updated_at`,
    [n.id, n.title, n.content, n.source_chat_id, n.created_at ?? t, t],
  );
}

export async function deleteNote(id: string) {
  await (await db()).execute("DELETE FROM notes WHERE id = $1", [id]);
}

// ---------- saved prompts ----------
export async function listPrompts(): Promise<SavedPrompt[]> {
  return (await db()).select<SavedPrompt[]>("SELECT * FROM prompts ORDER BY title COLLATE NOCASE");
}

export async function savePrompt(p: Omit<SavedPrompt, "created_at">) {
  await (await db()).execute(
    `INSERT INTO prompts (id, title, content, created_at) VALUES ($1,$2,$3,$4)
     ON CONFLICT(id) DO UPDATE SET title = excluded.title, content = excluded.content`,
    [p.id, p.title, p.content, now()],
  );
}

export async function deletePrompt(id: string) {
  await (await db()).execute("DELETE FROM prompts WHERE id = $1", [id]);
}

// ---------- folders ----------
export async function listFolders(): Promise<Folder[]> {
  return (await db()).select<Folder[]>("SELECT * FROM folders ORDER BY created_at");
}

export async function createFolder(name: string): Promise<Folder> {
  const f: Folder = { id: uid(), name, collapsed: 0, created_at: now() };
  await (await db()).execute("INSERT INTO folders (id, name, collapsed, created_at) VALUES ($1,$2,$3,$4)", [f.id, f.name, 0, f.created_at]);
  return f;
}

export async function updateFolder(id: string, patch: { name?: string; collapsed?: number }) {
  const d = await db();
  if (patch.name !== undefined) await d.execute("UPDATE folders SET name = $1 WHERE id = $2", [patch.name, id]);
  if (patch.collapsed !== undefined) await d.execute("UPDATE folders SET collapsed = $1 WHERE id = $2", [patch.collapsed, id]);
}

export async function deleteFolder(id: string) {
  const d = await db();
  await d.execute("UPDATE chats SET folder_id = NULL WHERE folder_id = $1", [id]);
  await d.execute("DELETE FROM folders WHERE id = $1", [id]);
}
