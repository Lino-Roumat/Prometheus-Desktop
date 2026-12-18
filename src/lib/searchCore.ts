// Local, UI-independent search. All values are bound parameters; FTS syntax is constructed
// from literal tokens rather than accepting operators from the search box.
export const SEARCH_KINDS = ["chat", "message", "project", "document", "note", "creation"] as const;
export type SearchKind = typeof SEARCH_KINDS[number];
export interface SearchOptions {
  query: string;
  kinds?: readonly SearchKind[];
  /** Undefined = all projects, null = outside every project. */
  projectId?: string | null;
  /** Inclusive UTC epoch milliseconds, matching last modification (creation for messages/documents). */
  from?: number;
  to?: number;
  limit?: number;
  /** Explicit opt-in; only local embeddings. */
  semantic?: { url: string; model: string };
}
export interface SearchResult {
  kind: SearchKind;
  id: string;
  title: string;
  snippet: string;
  chatId: string | null;
  collectionId: string | null;
  projectId: string | null;
  updatedAt: number;
  score: number;
  match: "keyword" | "semantic" | "recent";
}
export interface SearchResponse {
  results: SearchResult[];
  semantic: "off" | "used" | "unavailable";
  /** True while more eligible items remain to be embedded. */
  semanticPending?: boolean;
}
interface SearchDb {
  select<T>(query: string, values?: unknown[]): Promise<T>;
  execute(query: string, values?: unknown[]): Promise<unknown>;
}
type Embed = (url: string, model: string, input: string[]) => Promise<number[][]>;
type Row = Omit<SearchResult, "score" | "match"> & { rank: number };

export function ftsExpression(query: string): string {
  return [...new Set(query.slice(0, 512).normalize("NFC").match(/[\p{L}\p{N}\p{M}]+/gu) ?? [])]
    .slice(0, 24).map(t => '"' + t + '"*').join(" AND ");
}

// A document can belong to several projects. Resolve links at query time so a move or unlink
// needs no expensive re-index. Notes/creations inherit their source chat's current project.
const JOINS = `
 LEFT JOIN chats c ON c.id=e.chat_id
 LEFT JOIN collections col ON col.id=e.collection_id`;
const DATE = "CASE WHEN e.updated_at < 100000000000 THEN e.updated_at*1000 ELSE e.updated_at END";
const PROJECT = "CASE WHEN e.kind='project' THEN e.source_id ELSE c.project_id END";
const FIELDS = `e.kind, e.source_id AS id, CASE WHEN e.kind='message' THEN COALESCE(c.title,'Chat') ELSE e.title END AS title,
 e.chat_id AS chatId, e.collection_id AS collectionId, ${PROJECT} AS projectId, ${DATE} AS updatedAt`;
function filters(options: SearchOptions, values: unknown[]) {
  const bind = (v: unknown) => "$" + values.push(v);
  const where = ["(e.kind NOT IN ('chat','message') OR c.id IS NOT NULL)", "(e.kind<>'document' OR col.id IS NOT NULL)"];
  if (options.kinds) {
    const kinds = [...new Set(options.kinds)].filter(k => SEARCH_KINDS.includes(k));
    where.push(kinds.length ? `e.kind IN (${kinds.map(bind).join(",")})` : "0");
  }
  if (options.projectId !== undefined) {
    const link = "SELECT 1 FROM project_collections pc JOIN projects p ON p.id=pc.project_id WHERE pc.collection_id=e.collection_id";
    if (options.projectId === null) where.push(`(${PROJECT} IS NULL AND (e.kind<>'document' OR NOT EXISTS (${link})))`);
    else {
      const id = bind(options.projectId);
      where.push(`(${PROJECT}=${id} OR (e.kind='document' AND EXISTS (${link} AND pc.project_id=${id})))`);
    }
  }
  if (Number.isFinite(options.from)) where.push(`${DATE}>=${bind(options.from)}`);
  if (Number.isFinite(options.to)) where.push(`${DATE}<=${bind(options.to)}`);
  return where.join(" AND ");
}
const limitFor = (n: number | undefined) => Number.isFinite(n) ? Math.min(100, Math.max(1, Math.floor(n!))) : 50;
const clean = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 320);
const result = ({ rank, ...row }: Row, match: SearchResult["match"], score: number): SearchResult => ({ ...row, snippet: clean(row.snippet), match, score });
export function isLocalEmbedding(url: string, model: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
      && !u.username && !u.password && u.pathname === "/" && !u.search && !u.hash
      && !!model.trim() && !/cloud|https?:|@/i.test(model);
  } catch { return false; }
}
function cosine(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot=0, aa=0, bb=0;
  for (let i=0;i<a.length;i++) { dot+=a[i]*b[i]; aa+=a[i]*a[i]; bb+=b[i]*b[i]; }
  const score=dot/Math.sqrt(aa*bb);
  return Number.isFinite(score) ? score : 0;
}
const SEMANTIC_LIMIT = 48;
const BATCH = 12;
const EXCERPT = "substr(e.title || char(10) || e.body,1,1800)";
const validVector = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.length <= 4096 && v.every(n => typeof n === "number" && Number.isFinite(n));
type SemanticRow = Row & { entryId: number; vector?: string };

/** Incrementally embed a bounded batch on explicit semantic searches. The compact vector
 * cache is local, one model per entry, and invalidated by database triggers on edits.
 * The keyword index remains complete even when the optional model fails. */
export function createSearchService(getDb: () => Promise<SearchDb>, embed?: Embed) {
  return async function search(options: SearchOptions): Promise<SearchResponse> {
    const db = await getDb();
    const q = options.query.trim().slice(0, 512);
    const expression = ftsExpression(q);
    const values: unknown[] = [];
    const where = filters(options, values);
    const limit = limitFor(options.limit);
    let rows: Row[] = [];
    const recent = !q;
    if (expression) {
      const match = "$" + values.push(expression);
      const take = "$" + values.push(limit);
      rows = await db.select<Row[]>(`SELECT ${FIELDS},
        snippet(search_fts,-1,'','',' … ',24) AS snippet,
        bm25(search_fts,5.0,1.0) AS rank
        FROM search_fts JOIN search_entries e ON e.rowid=search_fts.rowid ${JOINS}
        WHERE search_fts MATCH ${match} AND ${where}
        ORDER BY rank, e.updated_at DESC, e.rowid LIMIT ${take}`, values);
    } else if (recent) {
      const take = "$" + values.push(limit);
      rows = await db.select<Row[]>(`SELECT ${FIELDS}, substr(e.body,1,320) AS snippet, 0 AS rank
        FROM search_entries e ${JOINS} WHERE ${where} AND e.kind<>'message'
        ORDER BY e.updated_at DESC,e.rowid DESC LIMIT ${take}`, values);
    }
    const keyword = rows.map((r,i) => result(r, recent ? "recent" : "keyword", 1/(i+1)));
    if (!options.semantic || !q) return { results: keyword, semantic: "off" };
    const cfg = options.semantic;
    if (!embed || !isLocalEmbedding(cfg.url,cfg.model)) return { results: keyword, semantic: "unavailable" };
    try {
      const args: unknown[] = [];
      const scoped = filters(options,args);
      const modelKey = new URL(cfg.url).origin + "|" + cfg.model;
      const model = "$" + args.push(modelKey);
      const missing = await db.select<SemanticRow[]>(`SELECT ${FIELDS}, e.rowid AS entryId,
        ${EXCERPT} AS snippet, 0 AS rank
        FROM search_entries e ${JOINS} WHERE ${scoped}
        AND NOT EXISTS (SELECT 1 FROM search_embeddings v WHERE v.entry_id=e.rowid AND v.model=${model})
        ORDER BY e.updated_at DESC,e.rowid DESC LIMIT ${SEMANTIC_LIMIT+1}`,args);
      const [queryVector] = await embed(cfg.url,cfg.model,[q]);
      if (!validVector(queryVector)) throw new Error("Missing query embedding");
      const candidates = missing.slice(0,SEMANTIC_LIMIT);
      for (let i=0;i<candidates.length;i+=BATCH) {
        const batch=candidates.slice(i,i+BATCH);
        const vectors=await embed(cfg.url,cfg.model,batch.map(r=>r.snippet || r.title));
        if (vectors.length!==batch.length || vectors.some(v=>!validVector(v) || v.length!==queryVector.length)) throw new Error("Invalid embeddings");
        for (let j=0;j<batch.length;j++) {
          const r=batch[j];
          // Compare the actual input before saving: an edit/deletion while the model
          // was running must not attach an old vector to new content or a reused rowid.
          await db.execute(`INSERT INTO search_embeddings(entry_id,model,vector)
            SELECT e.rowid,$1,$2 FROM search_entries e WHERE e.rowid=$3 AND e.kind=$4 AND e.source_id=$5 AND ${EXCERPT}=$6
            ON CONFLICT(entry_id) DO UPDATE SET model=excluded.model,vector=excluded.vector`,
            [modelKey,JSON.stringify(vectors[j]),r.entryId,r.kind,r.id,r.snippet]);
        }
      }
      const related: SearchResult[] = [];
      const seen=new Set(keyword.map(r=>r.kind+":"+r.id));
      // Iterate cached vectors in small pages; keep only the best matches in memory.
      // Scope and date predicates are applied before reading vector data.
      let cursor=0;
      for (;;) {
        const pageArgs=[...args,cursor];
        const page=await db.select<SemanticRow[]>(`SELECT ${FIELDS},e.rowid AS entryId,
          ${EXCERPT} AS snippet, v.vector, 0 AS rank
          FROM search_embeddings v JOIN search_entries e ON e.rowid=v.entry_id ${JOINS}
          WHERE ${scoped} AND v.model=${model} AND e.rowid>$${pageArgs.length}
          ORDER BY e.rowid LIMIT 128`,pageArgs);
        if (!page.length) break;
        cursor=page[page.length-1].entryId;
        for (const {entryId: _entryId, vector, ...r} of page) {
          if (seen.has(r.kind+":"+r.id)) continue;
          let v: unknown;
          try { v=JSON.parse(vector ?? ""); } catch { continue; }
          if (!validVector(v)) continue;
          const score=cosine(queryVector,v);
          if (score>=0.45) related.push(result(r,"semantic",score));
        }
        related.sort((a,b)=>b.score-a.score || b.updatedAt-a.updatedAt);
        related.splice(limit);
      }
      return { results: [...keyword,...related].slice(0,limit), semantic:"used", semanticPending:missing.length>SEMANTIC_LIMIT };
    } catch { return { results: keyword, semantic:"unavailable" }; }
  };
}
