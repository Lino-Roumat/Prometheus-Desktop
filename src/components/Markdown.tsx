import { memo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { Check, Copy } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";

function CodeBlock({ children, ...props }: React.HTMLAttributes<HTMLPreElement>) {
  const [copied, setCopied] = useState(false);
  const getText = (node: unknown): string => {
    if (typeof node === "string") return node;
    if (Array.isArray(node)) return node.map(getText).join("");
    if (node && typeof node === "object" && "props" in node) {
      return getText((node as { props: { children?: unknown } }).props.children);
    }
    return "";
  };
  const lang = (() => {
    const child = children as { props?: { className?: string } } | undefined;
    const m = /language-(\S+)/.exec(child?.props?.className ?? "");
    return m?.[1] ?? "";
  })();
  return (
    <div className="not-prose my-3 overflow-hidden rounded-lg border border-zinc-700/60 bg-zinc-950">
      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-1.5 text-xs text-zinc-400">
        <span>{lang || "code"}</span>
        <button
          className="flex items-center gap-1 hover:text-zinc-100"
          onClick={() => {
            navigator.clipboard.writeText(getText(children));
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre {...props} className="m-0 overflow-x-auto text-[13px] leading-relaxed text-zinc-100">
        {children}
      </pre>
    </div>
  );
}

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
      components={{
        pre: CodeBlock,
        a: ({ href, children }) => (
          <a
            href={href}
            onClick={(e) => {
              e.preventDefault();
              if (href) openUrl(href);
            }}
            className="cursor-pointer"
          >
            {children}
          </a>
        ),
      }}
    >
      {text}
    </ReactMarkdown>
  );
});
