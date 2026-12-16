// Creations: pages, pictures and documents the AI makes. The AI writes a fenced block
//
//   ```creation
//   title: My page
//   type: html
//   ---
//   ...the whole content...
//   ```
//
// The app finds these blocks in answers, saves them (with every version) and shows a card in the chat.
import { db, now, uid } from "./db";

export type CreationType = "html" | "svg" | "markdown";

export interface Creation {
  id: string;
  chat_id: string | null;
  title: string;
  type: CreationType;
  pinned: number;
  created_at: number;
  updated_at: number;
  /** newest version number and its text (joined in by listCreations) */
  version: number;
  content: string;
}

export interface CreationVersion {
  id: string;
  creation_id: string;
  n: number;
  content: string;
  message_id: string | null;
  block_idx: number | null;
  created_at: number;
}

/** Which saved creation a block of an answer became. */
export interface BlockRef {
  message_id: string;
  block_idx: number;
  creation_id: string;
  n: number;
  title: string;
  type: CreationType;
}

// ---------------------------------------------------------------- reading the AI's text

export interface ParsedBlock {
  start: number; // index of the opening line in the text's lines
  end: number; // index just after the closing line (or the end of the text)
  title: string;
  type: CreationType;
  id: string | null;
  content: string;
  closed: boolean;
}

export type Segment = { kind: "text"; text: string } | { kind: "creation"; block: ParsedBlock; idx: number };

const OPEN = /^(`{3,})\s*creation\s*$/i;
const HEADER = /^(title|type|id)\s*:\s*(.*)$/i;

export function normalizeType(raw: string | null | undefined, content: string): CreationType {
  const t = (raw ?? "").trim().toLowerCase();
  if (t === "html" || t === "htm" || t === "webpage" || t === "web") return "html";
  if (t === "svg" || t === "image/svg+xml") return "svg";
  if (t === "markdown" || t === "md" || t === "document" || t === "text") return "markdown";
  const head = content.trimStart().slice(0, 400).toLowerCase();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) return "svg";
  if (/^<!doctype html|^<html|<body|<div|<script|<style|<h1|<canvas/.test(head)) return "html";
  return "markdown";
}

/** Splits an answer into plain text and creation blocks. An unfinished block (still streaming) has closed=false. */
export function parseSegments(text: string): Segment[] {
  const lines = text.split("\n");
  const out: Segment[] = [];
  let buf: string[] = [];
  let idx = 0;
  const flush = () => {
    if (buf.length) out.push({ kind: "text", text: buf.join("\n") });
    buf = [];
  };
  let i = 0;
  while (i < lines.length) {
    const m = OPEN.exec(lines[i].trimEnd());
    if (!m) {
      buf.push(lines[i]);
      i++;
      continue;
    }
    const fenceLen = m[1].length;
    const start = i;
    i++;
    // header lines: title / type / id, then an optional --- line
    const header: Record<string, string> = {};
    while (i < lines.length) {
      const h = HEADER.exec(lines[i]);
      if (!h) break;
      header[h[1].toLowerCase()] = h[2].trim();
      i++;
    }
    if (i < lines.length && /^-{3,}\s*$/.test(lines[i])) i++;
    const body: string[] = [];
    let depth = 0;
    let closed = false;
    while (i < lines.length) {
      const l = lines[i];
      const f = /^(`{3,})(.*)$/.exec(l.trimEnd());
      if (f) {
        const len = f[1].length;
        const info = f[2].trim();
        if (len >= fenceLen && !info) {
          if (depth > 0 && len === fenceLen) depth--;
          else {
            closed = true;
            i++;
            break;
          }
        } else if (len === fenceLen && info) depth++;
      }
      body.push(l);
      i++;
    }
    flush();
    const content = body.join("\n").replace(/^\s*\n/, "").replace(/\s+$/, "");
    out.push({
      kind: "creation",
      idx: idx++,
      block: {
        start,
        end: i,
        title: (header.title ?? "").replace(/^["']|["']$/g, "").trim() || "Untitled",
        type: normalizeType(header.type, content),
        id: header.id?.trim() || null,
        content,
        closed,
      },
    });
  }
  flush();
  return out;
}

export const hasCreationBlock = (text: string) => /^`{3,}\s*creation\s*$/im.test(text);

/** Why a block is unusable, or null if it is fine. */
export function blockProblem(b: ParsedBlock): string | null {
  if (!b.content.trim()) return "The creation is empty.";
  if (!b.closed) return "The creation looks cut off (it never ended).";
  return null;
}

// ---------------------------------------------------------------- the system prompt

export const CREATIONS_PROMPT = `Creations: when the user asks you to make something they will keep, open or run (a web page, a small app or game, an SVG picture, a longer document), put it in a creation block instead of the chat text:

\`\`\`creation
title: Short title
type: html
---
(the complete content)
\`\`\`

Rules: type is html, svg or markdown. Write ONE self-contained file: inline CSS and JavaScript, no external links, libraries, fonts, images or network calls (they are blocked). If a markdown creation contains code fences, open and close the block with four backticks. To change a creation that already exists, send the COMPLETE updated content again in a new creation block with the same title, never a partial patch. Say a sentence or two outside the block. Do not use a creation block for short answers or code snippets.`;

export function creationsContext(existing: Creation[], budget = 14000): string {
  if (!existing.length) return "";
  const sorted = [...existing].sort((a, b) => b.updated_at - a.updated_at);
  let left = budget;
  const parts: string[] = ["Creations that already exist in this chat (to change one, send its full new content in a creation block with the same title):"];
  for (const c of sorted) {
    if (left > 800) {
      const body = c.content.length > left ? c.content.slice(0, left) + "\n…(shortened)" : c.content;
      left -= body.length;
      parts.push(`Title: ${c.title} (${c.type}, version ${c.version})\n\`\`\`\`\n${body}\n\`\`\`\``);
    } else parts.push(`Title: ${c.title} (${c.type}, version ${c.version})`);
  }
  return parts.join("\n\n");
}

// ---------------------------------------------------------------- saving

const LATEST = `SELECT c.*, v.n AS version, v.content AS content FROM creations c
  JOIN creation_versions v ON v.creation_id = c.id AND v.n = (SELECT MAX(n) FROM creation_versions WHERE creation_id = c.id)`;

export async function listCreations(): Promise<Creation[]> {
  return (await db()).select<Creation[]>(`${LATEST} ORDER BY c.pinned DESC, c.updated_at DESC`);
}

export async function listChatCreations(chatId: string): Promise<Creation[]> {
  return (await db()).select<Creation[]>(`${LATEST} WHERE c.chat_id = $1 ORDER BY c.updated_at DESC`, [chatId]);
}

export async function listVersions(creationId: string): Promise<CreationVersion[]> {
  return (await db()).select<CreationVersion[]>("SELECT * FROM creation_versions WHERE creation_id = $1 ORDER BY n", [creationId]);
}

export async function listBlockRefs(chatId: string): Promise<BlockRef[]> {
  return (await db()).select<BlockRef[]>(
    `SELECT v.message_id AS message_id, v.block_idx AS block_idx, v.creation_id AS creation_id, v.n AS n, c.title AS title, c.type AS type
     FROM creation_versions v JOIN creations c ON c.id = v.creation_id
     WHERE c.chat_id = $1 AND v.message_id IS NOT NULL`,
    [chatId],
  );
}

export async function addVersion(creationId: string, content: string, messageId: string | null, blockIdx: number | null): Promise<number> {
  const d = await db();
  const row = (await d.select<{ n: number | null }[]>("SELECT MAX(n) AS n FROM creation_versions WHERE creation_id = $1", [creationId]))[0];
  const n = (row?.n ?? 0) + 1;
  await d.execute(
    "INSERT INTO creation_versions (id, creation_id, n, content, message_id, block_idx, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [uid(), creationId, n, content, messageId, blockIdx, now()],
  );
  await d.execute("UPDATE creations SET updated_at = $1 WHERE id = $2", [now(), creationId]);
  return n;
}

/** Looks at a finished answer and saves every creation block in it. Returns the id of the last one touched. */
export async function saveCreationsFromAnswer(chatId: string, messageId: string, text: string): Promise<string | null> {
  const blocks = parseSegments(text).filter((s): s is Extract<Segment, { kind: "creation" }> => s.kind === "creation");
  if (!blocks.length) return null;
  const d = await db();
  let last: string | null = null;
  for (const { block, idx } of blocks) {
    if (!block.content.trim()) continue;
    const mine = await listChatCreations(chatId);
    const match =
      (block.id && mine.find((c) => c.id === block.id)) ||
      mine.find((c) => c.title.trim().toLowerCase() === block.title.trim().toLowerCase());
    let id: string;
    if (match) {
      id = match.id;
      if (match.type !== block.type) await d.execute("UPDATE creations SET type = $1 WHERE id = $2", [block.type, id]);
    } else {
      id = uid();
      await d.execute("INSERT INTO creations (id, chat_id, title, type, pinned, created_at, updated_at) VALUES ($1,$2,$3,$4,0,$5,$5)", [
        id,
        chatId,
        block.title,
        block.type,
        now(),
      ]);
    }
    await addVersion(id, block.content, messageId, idx);
    last = id;
  }
  return last;
}

export async function setPinned(id: string, pinned: boolean) {
  await (await db()).execute("UPDATE creations SET pinned = $1 WHERE id = $2", [pinned ? 1 : 0, id]);
}

export async function renameCreation(id: string, title: string) {
  await (await db()).execute("UPDATE creations SET title = $1 WHERE id = $2", [title, id]);
}

export async function deleteCreation(id: string) {
  const d = await db();
  await d.execute("DELETE FROM creation_versions WHERE creation_id = $1", [id]);
  await d.execute("DELETE FROM creations WHERE id = $1", [id]);
}

// ---------------------------------------------------------------- the locked-down preview

/** Applied to the preview frame itself (the csp attribute) and again inside the page. No network, no frames, no forms. */
export const PREVIEW_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; base-uri 'none'; form-action 'none'";

const BRIDGE = `(function(){var P=window.parent;function s(m){try{P.postMessage(m,'*')}catch(e){}}
window.addEventListener('error',function(e){s({pm:'error',message:(e.message||'Error')+(e.lineno?' (line '+e.lineno+')':'')})});
window.addEventListener('unhandledrejection',function(e){var r=e.reason;s({pm:'error',message:'Unhandled promise rejection: '+(r&&r.message||r)})});
document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[href]');if(a){var h=a.getAttribute('href')||'';if(h.charAt(0)!=='#')e.preventDefault()}},true);
document.addEventListener('submit',function(e){e.preventDefault()},true);
function h(){s({pm:'height',value:Math.max(document.documentElement.scrollHeight,document.body?document.body.scrollHeight:0)})}
window.addEventListener('load',function(){s({pm:'ready'});h();setTimeout(h,400)});
})();`;

const HEAD_INJECT = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}"><script>${BRIDGE}</script>`;

/** The full page that runs inside the sandboxed frame. */
export function previewDoc(type: CreationType, content: string): string {
  if (type === "svg") {
    return `<!doctype html><html><head>${HEAD_INJECT}<style>html,body{margin:0;height:100%}body{display:flex;align-items:center;justify-content:center;background:#fff}svg{max-width:100%;max-height:100vh;height:auto}</style></head><body>${content}</body></html>`;
  }
  // html: a meta refresh could navigate away, so it is removed
  let html = content.replace(/<meta[^>]+http-equiv\s*=\s*["']?refresh[^>]*>/gi, "");
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + HEAD_INJECT);
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (m) => `${m}<head>${HEAD_INJECT}</head>`);
  return `<!doctype html><html><head>${HEAD_INJECT}</head><body>${html}</body></html>`;
}

/** Quick checks that do not need to run the page. Returns a problem or null. */
export function staticProblem(type: CreationType, content: string): string | null {
  if (!content.trim()) return "The creation is empty.";
  if (type === "svg") {
    const doc = new DOMParser().parseFromString(content, "image/svg+xml");
    const err = doc.querySelector("parsererror");
    if (err) return "The SVG is not valid: " + (err.textContent ?? "").split("\n")[0].slice(0, 160);
    if (doc.documentElement.nodeName.toLowerCase() !== "svg") return "The SVG does not start with an <svg> tag.";
  }
  return null;
}

// ---------------------------------------------------------------- export

export const extFor = (t: CreationType) => (t === "html" ? "html" : t === "svg" ? "svg" : "md");
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|]/g, "").trim().slice(0, 80) || "creation";

/** A picture of an SVG, drawn at twice its size. */
export async function svgToPng(svg: string, scale = 2): Promise<Uint8Array> {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  let w = parseFloat(root.getAttribute("width") ?? "");
  let h = parseFloat(root.getAttribute("height") ?? "");
  const vb = (root.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
  if ((!w || !h) && vb.length === 4 && vb[2] && vb[3]) {
    w = w || vb[2];
    h = h || (w * vb[3]) / vb[2];
  }
  w = w || 800;
  h = h || 600;
  if (!root.getAttribute("xmlns")) root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  root.setAttribute("width", String(w));
  root.setAttribute("height", String(h));
  const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(root));
  return drawToPng(url, w, h, scale, "#ffffff");
}

/** A picture of a web page or document. Scripts are dropped; the page is drawn as it looks when it has loaded. */
export async function htmlToPng(html: string, width: number, height: number, scale = 2): Promise<Uint8Array> {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script,link,iframe,object,embed,meta,base,canvas,video,audio").forEach((n) => n.remove());
  doc.querySelectorAll("*").forEach((el) => {
    for (const a of [...el.attributes]) if (/^on/i.test(a.name)) el.removeAttribute(a.name);
  });
  const css = [...doc.querySelectorAll("style")].map((s) => (s.textContent ?? "").replace(/@import[^;]+;/g, "").replace(/\b(html|body)\b/g, ".pm-root")).join("\n");
  doc.querySelectorAll("style").forEach((n) => n.remove());
  const body = new XMLSerializer().serializeToString(doc.body).replace(/^<body[^>]*>|<\/body>$/g, "");
  const bg = doc.body.style.background || doc.body.style.backgroundColor || "#ffffff";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" class="pm-root" style="width:${width}px;min-height:${height}px;background:${bg};margin:0;font-family:system-ui,sans-serif"><style>${css}</style>${body}</div></foreignObject></svg>`;
  return drawToPng("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg), width, height, scale, "#ffffff");
}

async function drawToPng(url: string, w: number, h: number, scale: number, bg: string): Promise<Uint8Array> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not make the picture"))), "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}
