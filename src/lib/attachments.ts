/** Pictures and text files attached to a message. Stored as JSON in the message row. */
export interface Attachment {
  name: string;
  kind: "image" | "text";
  mime: string;
  /** pictures: base64 (no "data:" prefix) */
  data?: string;
  /** text files: the contents */
  text?: string;
  truncated?: boolean;
}

export const MAX_ATTACHMENTS = 10;
const MAX_TEXT_CHARS = 200_000;
const MAX_IMAGE_SIDE = 1280;

const TEXT_EXT = new Set([
  "txt", "md", "markdown", "csv", "tsv", "json", "jsonl", "xml", "yaml", "yml", "toml", "ini", "log", "html", "htm", "css",
  "js", "jsx", "ts", "tsx", "py", "rs", "go", "java", "c", "h", "cpp", "hpp", "cs", "rb", "php", "sh", "bat", "ps1", "sql", "lua", "kt", "swift", "tex", "srt", "env", "cfg", "conf",
]);
const IMAGE_MIME = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"]);

export function parseAttachments(json: string | null | undefined): Attachment[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? (v as Attachment[]) : [];
  } catch {
    return [];
  }
}

const ext = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";

function readAsText(file: File): Promise<string> {
  return file.text();
}

async function imageToJpeg(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * scale));
    c.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.85).split(",")[1];
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function pdfToText(file: File, maxChars = MAX_TEXT_CHARS): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: string[] = [];
  let total = 0;
  for (let i = 1; i <= doc.numPages && total <= maxChars; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let t = "";
    for (const it of content.items as { str?: string; hasEOL?: boolean }[]) {
      t += (it.str ?? "") + (it.hasEOL ? "\n" : " ");
    }
    pages.push(`--- page ${i} ---\n${t.trim()}`);
    total += t.length;
  }
  return pages.join("\n\n");
}

async function docxToText(file: File): Promise<string> {
  const mammoth = await import("mammoth");
  const r = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return r.value;
}

/** Turns a dropped, pasted or picked file into an attachment, or says why it can't be used. */
export async function fileToAttachment(file: File): Promise<{ attachment?: Attachment; error?: string }> {
  const name = file.name || "pasted-image.png";
  try {
    if (IMAGE_MIME.has(file.type)) {
      return { attachment: { name, kind: "image", mime: "image/jpeg", data: await imageToJpeg(file) } };
    }
    const isPdf = file.type === "application/pdf" || ext(name) === "pdf";
    const isDocx = ext(name) === "docx" || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    if (isPdf || isDocx) {
      let text = (isPdf ? await pdfToText(file) : await docxToText(file)).trim();
      if (!text.replace(/--- page \d+ ---/g, "").trim()) {
        return { error: `${name} has no text I can read${isPdf ? " (it may be a scan or pictures)" : ""}.` };
      }
      const truncated = text.length > MAX_TEXT_CHARS;
      if (truncated) text = text.slice(0, MAX_TEXT_CHARS);
      return { attachment: { name, kind: "text", mime: file.type || "application/octet-stream", text, truncated } };
    }
    if (file.type.startsWith("text/") || TEXT_EXT.has(ext(name)) || file.type === "application/json") {
      let text = await readAsText(file);
      const truncated = text.length > MAX_TEXT_CHARS;
      if (truncated) text = text.slice(0, MAX_TEXT_CHARS);
      if (text.includes("\u0000")) return { error: `${name} looks like a binary file, not text.` };
      return { attachment: { name, kind: "text", mime: file.type || "text/plain", text, truncated } };
    }
  } catch {
    return { error: `Could not read ${name}.` };
  }
  return { error: `${name}: this kind of file isn't supported yet. Pictures, PDF, Word (.docx) and text files (txt, md, csv, json, code…) work.` };
}

/** What the model receives for a message: the text, the contents of attached files, and the pictures. */
export function toPayload(content: string, json: string | null | undefined): { content: string; images?: string[] } {
  const atts = parseAttachments(json);
  if (!atts.length) return { content };
  let out = content;
  for (const a of atts) {
    if (a.kind === "text") {
      out += `\n\n[Attached file: ${a.name}${a.truncated ? " (shortened)" : ""}]\n\`\`\`\n${a.text ?? ""}\n\`\`\``;
    }
  }
  const images = atts.filter((a) => a.kind === "image" && a.data).map((a) => a.data!);
  return images.length ? { content: out.trim(), images } : { content: out.trim() };
}

/** Reads a PDF, Word or text file as plain text (used by the knowledge base, which allows much longer files). */
export async function fileToText(file: File, maxChars = 3_000_000): Promise<{ text?: string; error?: string }> {
  const name = file.name;
  try {
    const isPdf = file.type === "application/pdf" || ext(name) === "pdf";
    const isDocx = ext(name) === "docx" || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    if (isPdf || isDocx) {
      const text = (isPdf ? await pdfToText(file, maxChars) : await docxToText(file)).trim();
      if (!text.replace(/--- page \d+ ---/g, "").trim()) return { error: `No text to read${isPdf ? " (it may be a scan or pictures)" : ""}.` };
      return { text: text.slice(0, maxChars) };
    }
    if (file.type.startsWith("text/") || TEXT_EXT.has(ext(name)) || file.type === "application/json") {
      const text = await readAsText(file);
      if (text.includes("\u0000")) return { error: "This looks like a binary file, not text." };
      if (!text.trim()) return { error: "The file is empty." };
      return { text: text.slice(0, maxChars) };
    }
  } catch {
    return { error: "Could not read this file." };
  }
  return { error: "This kind of file isn't supported yet. PDF, Word (.docx) and text files work." };
}
