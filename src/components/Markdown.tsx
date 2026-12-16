import { memo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { Check, Copy } from "./icons";
import { openUrl } from "@tauri-apps/plugin-opener";
import { play } from "../lib/sound";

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
    <div className="not-prose group/code my-4 overflow-hidden rounded-card border border-codet/10 bg-code text-codet shadow-[0_1px_2px_rgb(0_0_0/0.1)]">
      <div className="flex h-10 items-center justify-between border-b border-codet/10 pl-4 pr-2 text-[12px] text-codet/55" style={{ fontFamily: "var(--font-mono)" }}>
        <span>{lang || "code"}</span>
        <button
          className="press flex h-7 items-center gap-1.5 rounded-pill border border-codet/15 px-2.5 font-sans text-[12px] font-semibold text-codet/80 hover:bg-codet/10 hover:text-codet"
          onClick={() => {
            navigator.clipboard.writeText(getText(children));
            play("copy");
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check size={13} className="text-ok" /> : <Copy size={13} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre {...props} className="!m-0 !rounded-none overflow-x-auto bg-transparent text-[13px] leading-relaxed">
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
