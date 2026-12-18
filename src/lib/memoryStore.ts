import { GLOBAL_SCOPE, memoryScope, safeMemoryValue, type Memory, type MemoryInput } from "./memoryCore.ts";

export interface MemoryDatabase {
  select<T>(sql: string, values?: unknown[]): Promise<T>;
  execute(sql: string, values?: unknown[]): Promise<{ rowsAffected: number }>;
}

/** Storage API for chat integration and the future Settings memory manager. */
export function createMemoryStore(getDb: () => Promise<MemoryDatabase>, clock = Date.now) {
  return {
    async list(scope?: string): Promise<Memory[]> {
      const db = await getDb();
      return scope === undefined
        ? db.select<Memory[]>("SELECT * FROM memories ORDER BY updated_at DESC")
        : db.select<Memory[]>("SELECT * FROM memories WHERE scope=$1 ORDER BY updated_at DESC", [scope]);
    },
    async candidates(projectId: string | null): Promise<Memory[]> {
      return (await getDb()).select<Memory[]>(
        "SELECT * FROM memories WHERE scope=$1 OR scope=$2 ORDER BY updated_at DESC",
        [GLOBAL_SCOPE, memoryScope(projectId)],
      );
    },
    async save(scope: string, input: MemoryInput, sourceId: string | null = null, explicit = true, timestamp = clock()) {
      if (!input.key || input.key.length > 120 || !safeMemoryValue(input.value)) throw new Error("Unsupported or sensitive memory.");
      const result = await (await getDb()).execute(
        `INSERT INTO memories (scope,key,category,value,created_at,updated_at,source_message_id,explicit)
         SELECT $1,$2,$3,$4,$5,$5,$6,$7
         WHERE $1='global' OR EXISTS (SELECT 1 FROM projects WHERE 'project:' || id=$1)
         ON CONFLICT(scope,key) DO UPDATE SET category=excluded.category,value=excluded.value,updated_at=excluded.updated_at,source_message_id=CASE WHEN memories.value=excluded.value AND memories.explicit=1 AND excluded.explicit=0 THEN memories.source_message_id ELSE excluded.source_message_id END,explicit=CASE WHEN memories.value=excluded.value THEN MAX(memories.explicit,excluded.explicit) ELSE excluded.explicit END
         WHERE excluded.updated_at >= memories.updated_at`,
        [scope,input.key,input.category,input.value,timestamp,sourceId,explicit ? 1 : 0],
      );
      return result.rowsAffected > 0;
    },
    async remove(scope: string, key: string) {
      return (await (await getDb()).execute("DELETE FROM memories WHERE scope=$1 AND key=$2", [scope,key])).rowsAffected > 0;
    },
    async clear(scope: string) {
      return (await (await getDb()).execute("DELETE FROM memories WHERE scope=$1", [scope])).rowsAffected;
    },
    async removeAutomaticSource(scope: string, sourceId: string, exceptKeys: string[] = []) {
      const except = exceptKeys.length ? " AND key NOT IN (" + exceptKeys.map((_, i) => "$" + (i + 3)).join(",") + ")" : "";
      await (await getDb()).execute("DELETE FROM memories WHERE scope=$1 AND source_message_id=$2 AND explicit=0" + except, [scope,sourceId,...exceptKeys]);
    },
  };
}
