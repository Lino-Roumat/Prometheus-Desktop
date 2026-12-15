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

/** Turns a dropped, pasted or picked file into an attachment, or says why it can't be used. */
export async function fileToAttachment(file: File): Promise<{ attachment?: Attachment; error?: string }> {
  const name = file.name || "pasted-image.png";
  try {
    if (IMAGE_MIME.has(file.type)) {
      return { attachment: { name, kind: "image", mime: "image/jpeg", data: await imageToJpeg(file) } };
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
  return { error: `${name}: this kind of file isn't supported yet. Pictures and text files (txt, md, csv, json, code…) work.` };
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
