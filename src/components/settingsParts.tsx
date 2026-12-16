import { Badge, SectionLabel } from "./ui";

/** One setting: a title and explanation on the left, the control on the right (or underneath with `stack`). */
export function Row({ title, desc, children, stack }: { title: string; desc?: React.ReactNode; children: React.ReactNode; stack?: boolean }) {
  return (
    <div className={`border-b border-line py-4 last:border-b-0 ${stack ? "" : "flex min-h-[4.5rem] items-center gap-6"}`}>
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-semibold text-tx">{title}</div>
        {desc && <div className="mt-0.5 text-[13px] leading-relaxed text-mu">{desc}</div>}
      </div>
      <div className={stack ? "mt-3" : "flex shrink-0 items-center gap-3"}>{children}</div>
    </div>
  );
}

export const Soon = () => <Badge>Coming soon</Badge>;

export function Heading({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-[22px] font-semibold tracking-[-0.01em] text-tx">{title}</h2>
      <p className="mt-1 text-[14px] text-mu">{desc}</p>
    </div>
  );
}

export function Label({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <SectionLabel className={`mb-3 mt-8 ${className}`}>{children}</SectionLabel>;
}
