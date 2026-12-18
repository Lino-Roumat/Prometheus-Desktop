import { CATEGORIES, GLOBAL_SCOPE, findDuplicate, memoryScope, normalize, safeMemoryValue, type Memory, type MemoryCategory, type MemoryInput, type MemorySource } from "./memoryCore.ts";

export interface MemoryDatabase {
  select<T>(sql: string, values?: unknown[]): Promise<T>;
  execute(sql: string, values?: unknown[]): Promise<{ rowsAffected: number }>;
}
export type SaveMeta = { source?: MemorySource; messageId?: string | null; chatId?: string | null; timestamp?: number };
export type SaveResult = { status: "added" | "updated" | "unchanged" | "skipped"; memory: Memory | null; previous?: Memory | null };
export type MemoryPatch = { value?: string; category?: MemoryCategory; pinned?: boolean; key?: string; scope?: string };
/** Earlier values kept per memory, so a future Settings page can show "used to be ...". */
export const HISTORY_PER_SLOT = 5;

const newId = () => (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, "");
const manualish = (s: MemorySource) => s === "explicit" || s === "manual";

/** The whole memory backend: chat uses remember/candidates/forget; a future Settings > Memory page can use
 * list/search/get/update/setPinned/remove/history/clear/exportAll/importAll/stats. */
export function createMemoryStore(getDb: () => Promise<MemoryDatabase>, clock = Date.now) {
  const all = async (sql: string, values: unknown[] = []) => (await getDb()).select<Memory[]>(sql, values);
  const run = async (sql: string, values: unknown[] = []) => (await (await getDb()).execute(sql, values)).rowsAffected;
  const insert = async (m: Memory) => {
    await run(
      `INSERT INTO memories (id,scope,key,category,value,status,pinned,source,source_message_id,source_chat_id,created_at,updated_at,last_used_at,use_count,superseded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [m.id, m.scope, m.key, m.category, m.value, m.status, m.pinned, m.source, m.source_message_id, m.source_chat_id, m.created_at, m.updated_at, m.last_used_at, m.use_count, m.superseded_by],
    );
  };
  const scopeExists = async (scope: string) => scope === GLOBAL_SCOPE
    || (await (await getDb()).select<{ n: number }[]>("SELECT COUNT(*) AS n FROM projects WHERE 'project:' || id = $1", [scope]))[0]?.n > 0;
  const prune = (scope: string, key: string) => run(
    `DELETE FROM memories WHERE scope=$1 AND key=$2 AND status='superseded' AND id NOT IN
     (SELECT id FROM memories WHERE scope=$1 AND key=$2 AND status='superseded' ORDER BY updated_at DESC LIMIT ${HISTORY_PER_SLOT})`,
    [scope, key],
  );
  const store = {
    /** Active memories, newest first. Pass a scope for one notebook, or nothing for all of them. */
    async list(scope?: string): Promise<Memory[]> {
      return scope === undefined
        ? all("SELECT * FROM memories WHERE status='active' ORDER BY pinned DESC, updated_at DESC")
        : all("SELECT * FROM memories WHERE status='active' AND scope=$1 ORDER BY pinned DESC, updated_at DESC", [scope]);
    },
    async get(id: string): Promise<Memory | null> {
      return (await all("SELECT * FROM memories WHERE id=$1", [id]))[0] ?? null;
    },
    /** Personal memories plus the current project's, the only ones a chat may ever see. */
    async candidates(projectId: string | null): Promise<Memory[]> {
      return all("SELECT * FROM memories WHERE status='active' AND (scope=$1 OR scope=$2) ORDER BY updated_at DESC", [GLOBAL_SCOPE, memoryScope(projectId)]);
    },
    /** Simple text search for the manager page. */
    async search(text: string, scope?: string): Promise<Memory[]> {
      const q = normalize(text);
      const rows = await store.list(scope);
      return q ? rows.filter((m) => normalize(m.value + " " + m.key).includes(q)) : rows;
    },
    /** Earlier values of the same memory, newest first. */
    async history(id: string): Promise<Memory[]> {
      const m = await store.get(id);
      if (!m) return [];
      return all("SELECT * FROM memories WHERE scope=$1 AND key=$2 AND status='superseded' ORDER BY updated_at DESC", [m.scope, m.key]);
    },
    /** Save a fact. Same slot or nearly the same words -> update in place (old value kept as history), never a duplicate.
     * Older evidence never overwrites newer, and automatic notes never change a pinned or hand-written memory. */
    async remember(scope: string, input: MemoryInput, meta: SaveMeta = {}): Promise<SaveResult> {
      const source = meta.source ?? "explicit";
      const now = meta.timestamp ?? clock();
      const key = input.key.trim().slice(0, 120);
      if (!key || !CATEGORIES.includes(input.category) || !safeMemoryValue(input.value)) throw new Error("Unsupported or sensitive memory.");
      if (!(await scopeExists(scope))) return { status: "skipped", memory: null };
      const existing = findDuplicate(await store.list(scope), { ...input, key }, scope);
      if (existing) {
        if (normalize(existing.value) === normalize(input.value)) {
          // Same fact again: refresh it, and let an explicit request "upgrade" an automatic note.
          const upgraded = manualish(source) && !manualish(existing.source) ? source : existing.source;
          await run("UPDATE memories SET updated_at=MAX(updated_at,$2), source=$3 WHERE id=$1", [existing.id, now, upgraded]);
          return { status: "unchanged", memory: { ...existing, source: upgraded, updated_at: Math.max(existing.updated_at, now) } };
        }
        if (now < existing.updated_at) return { status: "skipped", memory: existing };
        if ((existing.pinned || manualish(existing.source)) && !manualish(source) && source !== "auto") return { status: "skipped", memory: existing };
        const next: Memory = { ...existing, id: newId(), key: existing.key, category: input.category, value: input.value, source, status: "active",
          source_message_id: meta.messageId ?? null, source_chat_id: meta.chatId ?? null, created_at: now, updated_at: now, superseded_by: null };
        await run("UPDATE memories SET status='superseded', superseded_by=$2 WHERE id=$1", [existing.id, next.id]);
        await insert(next);
        await prune(scope, existing.key);
        return { status: "updated", memory: next, previous: existing };
      }
      const memory: Memory = { id: newId(), scope, key, category: input.category, value: input.value, status: "active", pinned: 0, source,
        source_message_id: meta.messageId ?? null, source_chat_id: meta.chatId ?? null, created_at: now, updated_at: now, last_used_at: null, use_count: 0, superseded_by: null };
      await insert(memory);
      return { status: "added", memory };
    },
    /** Edit by hand (manager page). Changing the words keeps the old value as history. */
    async update(id: string, patch: MemoryPatch): Promise<Memory | null> {
      const m = await store.get(id);
      if (!m || m.status !== "active") return null;
      if (patch.value !== undefined && !safeMemoryValue(patch.value)) throw new Error("Unsupported or sensitive memory.");
      if (patch.category !== undefined && !CATEGORIES.includes(patch.category)) throw new Error("Unknown category.");
      if (patch.scope !== undefined && !(await scopeExists(patch.scope))) throw new Error("That project no longer exists.");
      const moved = (patch.scope !== undefined && patch.scope !== m.scope) || (patch.key !== undefined && patch.key !== m.key);
      if (moved) {
        const scope = patch.scope ?? m.scope, key = patch.key ?? m.key;
        await run("DELETE FROM memories WHERE scope=$1 AND key=$2 AND status='active' AND id<>$3", [scope, key, id]);
        await run("UPDATE memories SET scope=$2, key=$3 WHERE id=$1", [id, scope, key]);
      }
      if (patch.pinned !== undefined) await run("UPDATE memories SET pinned=$2 WHERE id=$1", [id, patch.pinned ? 1 : 0]);
      if ((patch.value !== undefined && patch.value !== m.value) || patch.category !== undefined) {
        const fresh = (await store.get(id))!;
        const next: Memory = { ...fresh, id: newId(), value: patch.value ?? fresh.value, category: patch.category ?? fresh.category, source: "manual", updated_at: clock(), superseded_by: null };
        await run("UPDATE memories SET status='superseded', superseded_by=$2 WHERE id=$1", [id, next.id]);
        await insert(next);
        await prune(next.scope, next.key);
        return next;
      }
      return store.get(id);
    },
    async setPinned(id: string, pinned: boolean) {
      return (await run("UPDATE memories SET pinned=$2 WHERE id=$1 AND status='active'", [id, pinned ? 1 : 0])) > 0;
    },
    /** Forget one memory completely, including its earlier values. */
    async remove(id: string) {
      const m = await store.get(id);
      if (!m) return false;
      await run("DELETE FROM memories WHERE scope=$1 AND key=$2", [m.scope, m.key]);
      return true;
    },
    async removeKey(scope: string, key: string) {
      return (await run("DELETE FROM memories WHERE scope=$1 AND key=$2", [scope, key])) > 0;
    },
    /** Forget a whole notebook (personal or one project). Returns how many memories were active. */
    async clear(scope: string) {
      const n = (await store.list(scope)).length;
      await run("DELETE FROM memories WHERE scope=$1", [scope]);
      return n;
    },
    async clearAll() {
      const n = (await store.list()).length;
      await run("DELETE FROM memories");
      return n;
    },
    /** When a message is edited, automatic notes taken from its old wording go away. */
    async removeAutomaticSource(scope: string, sourceId: string, exceptKeys: string[] = []) {
      const except = exceptKeys.length ? " AND key NOT IN (" + exceptKeys.map((_, i) => "$" + (i + 3)).join(",") + ")" : "";
      await run("DELETE FROM memories WHERE scope=$1 AND source_message_id=$2 AND source IN ('auto','model') AND status='active'" + except, [scope, sourceId, ...exceptKeys]);
    },
    async markUsed(ids: string[]) {
      if (!ids.length) return;
      await run(`UPDATE memories SET last_used_at=$1, use_count=use_count+1 WHERE id IN (${ids.map((_, i) => "$" + (i + 2)).join(",")})`, [clock(), ...ids]);
    },
    async stats(): Promise<{ scope: string; count: number; pinned: number; lastUpdated: number }[]> {
      return (await getDb()).select("SELECT scope, COUNT(*) AS count, SUM(pinned) AS pinned, MAX(updated_at) AS lastUpdated FROM memories WHERE status='active' GROUP BY scope ORDER BY scope");
    },
    /** Everything, as plain data, for "Export my memories". */
    async exportAll() {
      return { version: 2, exportedAt: clock(), memories: await all("SELECT * FROM memories ORDER BY scope, key, updated_at DESC") };
    },
    async importAll(data: { memories?: Partial<Memory>[] }) {
      let n = 0;
      for (const m of data.memories ?? []) {
        if (m.status && m.status !== "active") continue;
        if (!m.scope || !m.key || !m.value || !m.category) continue;
        try { if ((await store.remember(m.scope, { key: m.key, category: m.category, value: m.value }, { source: "manual", timestamp: m.updated_at })).status !== "skipped") n++; } catch { /* skip bad rows */ }
      }
      return n;
    },
  };
  return store;
}
export type MemoryStore = ReturnType<typeof createMemoryStore>;
