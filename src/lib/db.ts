import Database from "@tauri-apps/plugin-sql";
import type { Chat, Message, Project, Settings } from "./types";
import { DEFAULT_SETTINGS } from "./types";

let dbPromise: Promise<Database> | null = null;
function db() {
  if (!dbPromise) dbPromise = Database.load("sqlite:camelai.db");
  return dbPromise;
}

export const uid = () => crypto.randomUUID();
export const now = () => Date.now();

// ---------- settings ----------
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
  return s as unknown as Settings;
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
  const p: Project = { id: uid(), name, instructions, model, created_at: now(), updated_at: now() };
  await (await db()).execute(
    "INSERT INTO projects (id, name, instructions, model, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6)",
    [p.id, p.name, p.instructions, p.model, p.created_at, p.updated_at],
  );
  return p;
}

export async function updateProject(p: Project) {
  await (await db()).execute(
    "UPDATE projects SET name=$1, instructions=$2, model=$3, updated_at=$4 WHERE id=$5",
    [p.name, p.instructions, p.model, now(), p.id],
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

export async function createChat(projectId: string | null, model: string | null): Promise<Chat> {
  const c: Chat = {
    id: uid(),
    project_id: projectId,
    title: "New chat",
    model,
    pinned: 0,
    created_at: now(),
    updated_at: now(),
  };
  await (await db()).execute(
    "INSERT INTO chats (id, project_id, title, model, pinned, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [c.id, c.project_id, c.title, c.model, c.pinned, c.created_at, c.updated_at],
  );
  return c;
}

export async function updateChat(c: Pick<Chat, "id"> & Partial<Chat>) {
  const fields: string[] = [];
  const values: unknown[] = [];
  for (const k of ["title", "model", "pinned", "project_id"] as const) {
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

export async function insertMessage(m: Message) {
  await (await db()).execute(
    "INSERT INTO messages (id, chat_id, role, content, thinking, model, error, tokens_per_sec, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [m.id, m.chat_id, m.role, m.content, m.thinking, m.model, m.error, m.tokens_per_sec, m.created_at],
  );
  await (await db()).execute("UPDATE chats SET updated_at = $1 WHERE id = $2", [now(), m.chat_id]);
}

export async function deleteMessagesFrom(chatId: string, createdAt: number) {
  await (await db()).execute("DELETE FROM messages WHERE chat_id = $1 AND created_at >= $2", [chatId, createdAt]);
}
