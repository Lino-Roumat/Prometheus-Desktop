// The knowledge base: collections of documents, split into passages, searched by meaning (Ollama embeddings)
// or, when no embedding model is installed, by matching words.
import { db, uid, now } from "./db";
import { fileToText } from "./attachments";
import { ollamaEmbed } from "./ollama";
import type { Collection, KDocument, ModelInfo, Source } from "./types";

export const EMBED_RECOMMENDED = "nomic-embed-text";

const EMBED_NAME = /embed|bge-|minilm|e5-|gte-/i;
export const isEmbedModel = (m: ModelInfo) => m.capabilities?.includes("embedding") || EMBED_NAME.test(m.name);

/** The model used to index and search, or "" when none is installed. */
export function pickEmbedModel(models: ModelInfo[], preferred: string): string {
  const embeds = models.filter(isEmbedModel);
  if (preferred && embeds.some((m) => m.name === preferred)) return preferred;
  return (embeds.find((m) => m.name.startsWith(EMBED_RECOMMENDED)) ?? embeds[0])?.name ?? "";
}

export interface KnowledgeConfig {
  ollamaUrl: string;
  embedModel: string;
}

// ---------- change notifications (so pages refresh while documents are being indexed) ----------
const listeners = new Set<() => void>();
export const onKnowledgeChange = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
const notify = () => listeners.forEach((f) => f());

// ---------- collections ----------
export async function listCollections(): Promise<Collection[]> {
  return (await db()).select<Collection[]>(
    `SELECT c.*,
       (SELECT COUNT(*) FROM documents d WHERE d.collection_id = c.id) AS doc_count,
       (SELECT COALESCE(SUM(size), 0) FROM documents d WHERE d.collection_id = c.id) AS bytes,
       (SELECT COUNT(*) FROM documents d WHERE d.collection_id = c.id AND d.status = 'indexing') AS indexing,
       (SELECT COALESCE(AVG(progress), 0) FROM documents d WHERE d.collection_id = c.id AND d.status = 'indexing') AS progress
     FROM collections c ORDER BY c.name COLLATE NOCASE`,
  );
}

export async function createCollection(name: string): Promise<Collection> {
  const c = { id: uid(), name, icon: null, created_at: now(), doc_count: 0, bytes: 0, indexing: 0, progress: 0 };
  await (await db()).execute("INSERT INTO collections (id, name, icon, created_at) VALUES ($1,$2,$3,$4)", [c.id, c.name, null, c.created_at]);
  notify();
  return c;
}

export async function renameCollection(id: string, name: string) {
  await (await db()).execute("UPDATE collections SET name = $1 WHERE id = $2", [name, id]);
  notify();
}

export async function deleteCollection(id: string) {
  const d = await db();
  await d.execute("DELETE FROM chunks WHERE collection_id = $1", [id]);
  await d.execute("DELETE FROM documents WHERE collection_id = $1", [id]);
  await d.execute("DELETE FROM project_collections WHERE collection_id = $1", [id]);
  await d.execute("DELETE FROM collections WHERE id = $1", [id]);
  notify();
}

// ---------- projects use collections as their files ----------
export async function listProjectLinks(): Promise<Record<string, string[]>> {
  const rows = await (await db()).select<{ project_id: string; collection_id: string }[]>("SELECT project_id, collection_id FROM project_collections");
  const out: Record<string, string[]> = {};
  for (const r of rows) (out[r.project_id] ??= []).push(r.collection_id);
  return out;
}

export async function setProjectLink(projectId: string, collectionId: string, linked: boolean) {
  const d = await db();
  if (linked) await d.execute("INSERT OR IGNORE INTO project_collections (project_id, collection_id) VALUES ($1,$2)", [projectId, collectionId]);
  else await d.execute("DELETE FROM project_collections WHERE project_id = $1 AND collection_id = $2", [projectId, collectionId]);
  notify();
}

export async function clearProjectLinks(projectId: string) {
  await (await db()).execute("DELETE FROM project_collections WHERE project_id = $1", [projectId]);
}

// ---------- documents ----------
export async function listDocuments(collectionId: string): Promise<Omit<KDocument, "text">[]> {
  return (await db()).select(
    "SELECT id, collection_id, name, mime, size, status, error, progress, chunk_count, embedded, created_at FROM documents WHERE collection_id = $1 ORDER BY created_at, name",
    [collectionId],
  );
}

/** Search: documents whose name matches, with their collection's name. Empty query lists the newest. */
export async function searchDocuments(q: string, limit = 20): Promise<{ id: string; collection_id: string; name: string; collection: string }[]> {
  const like = `%${q}%`;
  return (await db()).select(
    "SELECT d.id, d.collection_id, d.name, c.name AS collection FROM documents d JOIN collections c ON c.id = d.collection_id WHERE d.name LIKE $1 ORDER BY d.created_at DESC LIMIT $2",
    [like, limit],
  );
}

export async function getDocument(id: string): Promise<KDocument | null> {
  return ((await (await db()).select<KDocument[]>("SELECT * FROM documents WHERE id = $1", [id]))[0]) ?? null;
}

export async function listChunks(documentId: string): Promise<{ id: string; idx: number; text: string }[]> {
  return (await db()).select("SELECT id, idx, text FROM chunks WHERE document_id = $1 ORDER BY idx", [documentId]);
}

export async function deleteDocument(id: string) {
  const d = await db();
  await d.execute("DELETE FROM chunks WHERE document_id = $1", [id]);
  await d.execute("DELETE FROM documents WHERE id = $1", [id]);
  notify();
}

/** Chats that quoted a document in an answer. */
export async function chatsQuoting(documentId: string): Promise<{ id: string; title: string }[]> {
  return (await db()).select(
    `SELECT DISTINCT c.id, c.title FROM messages m JOIN chats c ON c.id = m.chat_id
     WHERE m.sources LIKE $1 ORDER BY c.updated_at DESC`,
    [`%"doc_id":"${documentId}"%`],
  );
}

// ---------- splitting into passages ----------
const CHUNK = 900;
const OVERLAP = 150;

export function chunkText(text: string): string[] {
  const paras = text
    .replace(/\r/g, "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: string[] = [];
  let cur = "";
  const flush = () => {
    if (cur.trim()) out.push(cur.trim());
    cur = cur.length > OVERLAP ? cur.slice(-OVERLAP) : "";
  };
  for (const p of paras) {
    if (p.length > CHUNK) {
      // a very long paragraph: cut it at sentence ends where possible
      if (cur.trim()) flush();
      let rest = p;
      while (rest.length > CHUNK) {
        let cut = rest.lastIndexOf(". ", CHUNK);
        if (cut < CHUNK / 2) cut = rest.lastIndexOf(" ", CHUNK);
        if (cut < CHUNK / 2) cut = CHUNK;
        out.push(rest.slice(0, cut + 1).trim());
        rest = rest.slice(Math.max(0, cut + 1 - OVERLAP));
      }
      cur = rest;
      continue;
    }
    if (cur.length + p.length + 2 > CHUNK && cur.trim()) flush();
    cur += (cur ? "\n\n" : "") + p;
  }
  if (cur.trim() && (out.length === 0 || cur.trim().length > OVERLAP + 20 || !out[out.length - 1].endsWith(cur.trim()))) out.push(cur.trim());
  return out;
}

// ---------- vectors ----------
const vecCache = new Map<string, Float32Array>();

function encodeVec(v: number[]): string {
  const bytes = new Uint8Array(new Float32Array(v).buffer);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function decodeVec(b64: string): Float32Array {
  const s = atob(b64);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}
function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0, na = 0, nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

// ---------- indexing (one document at a time, in the background) ----------
let queue: Promise<void> = Promise.resolve();

async function setDoc(id: string, patch: Record<string, unknown>) {
  const keys = Object.keys(patch);
  await (await db()).execute(`UPDATE documents SET ${keys.map((k, i) => `${k} = $${i + 1}`).join(", ")} WHERE id = $${keys.length + 1}`, [...Object.values(patch), id]);
  notify();
}

async function indexText(docId: string, collectionId: string, text: string, cfg: KnowledgeConfig) {
  const d = await db();
  await d.execute("DELETE FROM chunks WHERE document_id = $1", [docId]);
  const pieces = chunkText(text);
  const ids = pieces.map(() => uid());
  await setDoc(docId, { text, chunk_count: pieces.length, progress: 5, status: "indexing", error: null });
  let embedded = 0;
  let vectors: (number[] | null)[] = pieces.map(() => null);
  if (cfg.embedModel) {
    try {
      const BATCH = 16;
      for (let i = 0; i < pieces.length; i += BATCH) {
        const out = await ollamaEmbed(cfg.ollamaUrl, cfg.embedModel, pieces.slice(i, i + BATCH));
        out.forEach((v, j) => (vectors[i + j] = v));
        await setDoc(docId, { progress: Math.min(95, 5 + Math.round(((i + BATCH) / pieces.length) * 90)) });
      }
      embedded = vectors.every((v) => v && v.length) ? 1 : 0;
    } catch {
      vectors = pieces.map(() => null); // fall back to matching words
    }
  }
  for (let i = 0; i < pieces.length; i++) {
    await d.execute("INSERT INTO chunks (id, document_id, collection_id, idx, text, embedding) VALUES ($1,$2,$3,$4,$5,$6)", [
      ids[i], docId, collectionId, i, pieces[i], embedded && vectors[i] ? encodeVec(vectors[i]!) : null,
    ]);
  }
  await setDoc(docId, { status: "ready", progress: 100, embedded });
}

/** Adds files to a collection. Rows appear straight away; reading and indexing continue in the background. */
export async function addFiles(collectionId: string, files: File[], cfg: KnowledgeConfig) {
  const d = await db();
  for (const f of files) {
    const id = uid();
    await d.execute("INSERT INTO documents (id, collection_id, name, mime, size, text, status, progress, created_at) VALUES ($1,$2,$3,$4,$5,'','indexing',0,$6)", [
      id, collectionId, f.name, f.type || null, f.size, now(),
    ]);
    notify();
    queue = queue.then(async () => {
      try {
        const r = await fileToText(f);
        if (!r.text) await setDoc(id, { status: "failed", error: r.error ?? "Could not read this file." });
        else await indexText(id, collectionId, r.text, cfg);
      } catch (e) {
        await setDoc(id, { status: "failed", error: String(e) }).catch(() => {});
      }
    });
  }
}

/** Adds a piece of text (such as a saved note) as a document. */
export async function addText(collectionId: string, name: string, text: string, cfg: KnowledgeConfig) {
  return addFiles(collectionId, [new File([text], name.endsWith(".md") || name.endsWith(".txt") ? name : name + ".md", { type: "text/markdown" })], cfg);
}

/** Splits and embeds documents again, for example after an embedding model was installed. */
export function reindex(documentIds: string[], cfg: KnowledgeConfig) {
  for (const id of documentIds) {
    queue = queue.then(async () => {
      const doc = await getDocument(id);
      if (!doc || !doc.text) return;
      try {
        await indexText(id, doc.collection_id, doc.text, cfg);
      } catch (e) {
        await setDoc(id, { status: "failed", error: String(e) }).catch(() => {});
      }
    });
  }
}

export async function documentsNeedingEmbeddings(): Promise<string[]> {
  return (await (await db()).select<{ id: string }[]>("SELECT id FROM documents WHERE status = 'ready' AND embedded = 0 AND text <> ''")).map((r) => r.id);
}

// ---------- finding passages for a question ----------
const STOP = new Set("the and for are but not you all can had her was one our out has have this that with from they been will what when where which who how why est les des une que qui pour dans sur pas par avec sont plus ce cette ses mes tes mon ton son and der die das und ist nicht ein eine".split(" "));
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const tokens = (s: string) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w));

export const MAX_SOURCES = 5;

export async function retrieve(collectionIds: string[], query: string, cfg: KnowledgeConfig): Promise<Source[]> {
  if (!collectionIds.length || !query.trim()) return [];
  const rows = await (await db()).select<{ id: string; text: string; embedding: string | null; document_id: string; collection_id: string; doc: string }[]>(
    `SELECT c.id, c.text, c.embedding, c.document_id, c.collection_id, d.name AS doc
     FROM chunks c JOIN documents d ON d.id = c.document_id
     WHERE c.collection_id IN (${collectionIds.map((_, i) => "$" + (i + 1)).join(",")}) AND d.status = 'ready'`,
    collectionIds,
  );
  if (!rows.length) return [];
  let scored: { r: (typeof rows)[number]; score: number }[] | null = null;
  if (cfg.embedModel && rows.every((r) => r.embedding)) {
    try {
      const [q] = await ollamaEmbed(cfg.ollamaUrl, cfg.embedModel, [query.slice(0, 2000)]);
      const qv = Float32Array.from(q);
      scored = rows
        .map((r) => {
          let v = vecCache.get(r.id);
          if (!v) vecCache.set(r.id, (v = decodeVec(r.embedding!)));
          return { r, score: cosine(qv, v) };
        })
        .filter((x) => x.score >= 0.3);
    } catch {
      scored = null;
    }
  }
  if (!scored) {
    const qt = [...new Set(tokens(query))];
    if (!qt.length) return [];
    const docs = rows.map((r) => new Set(tokens(r.text)));
    const idf = qt.map((t) => Math.log(1 + rows.length / (1 + docs.filter((s) => s.has(t)).length)));
    scored = rows
      .map((r, i) => ({ r, score: qt.reduce((n, t, k) => n + (docs[i].has(t) ? idf[k] : 0), 0) }))
      .filter((x) => x.score > 0);
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, MAX_SOURCES).map((x, i) => ({ n: i + 1, doc_id: x.r.document_id, doc: x.r.doc, collection_id: x.r.collection_id, text: x.r.text }));
}

export function parseSources(json: string | null | undefined): Source[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? (v as Source[]) : [];
  } catch {
    return [];
  }
}

export function parseIds(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** The part of the system prompt that hands the passages to the model. */
export function sourcesPrompt(sources: Source[]): string {
  if (!sources.length) return "";
  return (
    "The user has linked their own documents. Here are passages that may help. Use them when they are relevant, and mention which passage you used like [1] or [2]. " +
    "If they do not contain the answer, say so instead of guessing.\n\n" +
    sources.map((s) => `[${s.n}] From "${s.doc}":\n${s.text}`).join("\n\n")
  );
}
