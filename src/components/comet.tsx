// Comet design: the shared Spark logo, companions and control icons.
// The drawings live once in src/assets/comet/*.svg (from Lino's design handoff); every screen uses them through here.
import { createContext, useContext, useId, useMemo } from "react";
import sparkSvg from "../assets/comet/spark.svg?raw";
import violetSvg from "../assets/comet/violet.svg?raw";
import emberSvg from "../assets/comet/ember.svg?raw";
import voltSvg from "../assets/comet/volt.svg?raw";
import frostSvg from "../assets/comet/frost.svg?raw";
import monoSvg from "../assets/comet/mono.svg?raw";
import bloomSvg from "../assets/comet/bloom.svg?raw";
import projectsSvg from "../assets/comet/projects.svg?raw";
import sendSvg from "../assets/comet/send.svg?raw";
import clipSvg from "../assets/comet/clip.svg?raw";
import collapseSvg from "../assets/comet/collapse.svg?raw";
import expandSvg from "../assets/comet/expand.svg?raw";
import { companionOf, type CompanionId } from "../lib/companions";
import type { MascotState } from "../lib/mascotMotion";
import { CompanionEffects } from "./CompanionEffects";

const RAW: Record<CompanionId, string> = { violet: violetSvg, ember: emberSvg, volt: voltSvg, frost: frostSvg, bloom: bloomSvg, mono: monoSvg };

/** Strips the outer <svg> so we can draw the inner shapes with our own sizing and accessibility attributes. */
const inner = (svg: string) => svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
const viewBox = (svg: string) => /viewBox="([^"]+)"/.exec(svg)?.[1] ?? "0 0 24 24";

/** The companion the person picked (Settings > Appearance). */
export const CompanionContext = createContext<CompanionId>("violet");
export const useCompanion = () => useContext(CompanionContext);

export type CompanionMotion = "none" | "float" | "bob" | "shake";

/** All six companion illustrations use a shared canvas and independent gradient IDs. */
export function Companion({
  id,
  size = 148,
  motion = "none",
  label,
  activity,
  className = "",
}: {
  id?: CompanionId;
  size?: number;
  motion?: CompanionMotion;
  /** accessible name; without one the drawing is decorative */
  label?: string;
  activity?: MascotState;
  className?: string;
}) {
  const chosen = useCompanion();
  const c = companionOf(id ?? chosen);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const body = useMemo(() => inner(RAW[c.id]).replace(/fill(Violet|Ember|Volt|Frost|Bloom|Mono)/g, (m) => `${m}-${uid}`), [c.id, uid]);
  return (
    <svg
      viewBox={viewBox(RAW[c.id])}
      width={size}
      height={(size * 100) / 150}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-companion={c.id}
      data-motion={motion}
      data-activity={activity}
      data-size={size >= 64 ? "large" : "small"}
      className={`companion shrink-0 overflow-visible ${className}`}
    >
      <g className="companion-body" dangerouslySetInnerHTML={{ __html: body }} />
      <CompanionEffects state={activity} />
    </svg>
  );
}

/** The Spark logo. White on charcoal, graphite on light: it takes the text colour. */
export function SparkMark({ size = 36, className = "" }: { size?: number; className?: string }) {
  const body = useMemo(() => inner(sparkSvg), []);
  return (
    <svg
      data-testid="spark-brand-mark"
      viewBox={viewBox(sparkSvg)}
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden
      className={`shrink-0 ${className}`}
      dangerouslySetInnerHTML={{ __html: body }}
    />
  );
}

/** Spark plus the PROMETHEUS wordmark: the app's one brand lockup. */
export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-tx" aria-label="Prometheus">
      <SparkMark size={36} />
      {!compact && <span className="font-brand truncate text-[15px] font-extrabold uppercase tracking-[0.12em]">Prometheus</span>}
    </span>
  );
}

function lineIcon(svg: string, name: string) {
  const body = inner(svg);
  const vb = viewBox(svg);
  const Icon = ({ size = 20, className = "" }: { size?: number; className?: string }) => (
    <svg
      viewBox={vb}
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={`shrink-0 ${className}`}
      dangerouslySetInnerHTML={{ __html: body }}
    />
  );
  Icon.displayName = name;
  return Icon;
}

export const ProjectsIcon = lineIcon(projectsSvg, "ProjectsIcon");
export const SendIcon = lineIcon(sendSvg, "SendIcon");
export const ClipIcon = lineIcon(clipSvg, "ClipIcon");
export const CollapseIcon = lineIcon(collapseSvg, "CollapseIcon");
export const ExpandIcon = lineIcon(expandSvg, "ExpandIcon");
