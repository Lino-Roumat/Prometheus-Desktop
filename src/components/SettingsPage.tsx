import { useEffect, useState } from "react";
import { Brain, CheckCircle2, Cpu, Database, Download, Globe, Info, Loader2, Palette, RefreshCw, Settings2, XCircle } from "./icons";
import type { ModelInfo, Settings } from "../lib/types";
import { ACCENTS, APP_ICONS, FONTS, THEMES, resolveTheme, systemIsDark } from "../lib/appearance";
import type { UpdateState } from "../lib/updater";
import { PrivacyBadge } from "./PrivacyBadge";
import { Search as SearchIcon, Folder as FolderIcon, Plus as PlusIcon, Trash2 as TrashIcon, Pencil as PencilIcon } from "./icons";

export type SettingsSection = "general" | "appearance" | "models" | "memory" | "web" | "data" | "about";

const SECTIONS: { id: SettingsSection; label: string; icon: React.ReactNode }[] = [
  { id: "general", label: "General", icon: <Settings2 size={16} /> },
  { id: "appearance", label: "Appearance", icon: <Palette size={16} /> },
  { id: "models", label: "Models", icon: <Cpu size={16} /> },
  { id: "memory", label: "Memory", icon: <Brain size={16} /> },
  { id: "web", label: "Web search", icon: <Globe size={16} /> },
  { id: "data", label: "Data and privacy", icon: <Database size={16} /> },
  { id: "about", label: "About and updates", icon: <Info size={16} /> },
];

const pill = "rounded-full border border-zinc-300 bg-white px-4 py-2 text-sm outline-none focus:border-ember-400";
const chip = (on: boolean) =>
  `rounded-full border px-4 py-1.5 text-sm transition ${on ? "border-ember-400 bg-ember-500/15 font-medium" : "border-zinc-300 hover:bg-zinc-200/60"}`;
const btn = "pm-btn flex items-center gap-2 rounded-full border border-zinc-300 px-4 py-1.5 text-sm hover:bg-zinc-200/60 disabled:opacity-50";

function Row({ title, desc, children, stack }: { title: string; desc?: string; children: React.ReactNode; stack?: boolean }) {
  return (
    <div className={`border-b border-zinc-200 py-4 ${stack ? "" : "flex items-center gap-6"}`}>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{title}</div>
        {desc && <div className="mt-0.5 text-[13px] text-zinc-500">{desc}</div>}
      </div>
      <div className={stack ? "mt-3" : "shrink-0"}>{children}</div>
    </div>
  );
}

function Toggle({ on, onChange, disabled }: { on: boolean; onChange?: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange?.(!on)}
      className={`relative h-[24px] w-[42px] rounded-full transition-colors duration-200 disabled:opacity-50 ${on ? "bg-ember-500" : "bg-zinc-300"}`}
    >
      <span className={`absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow transition-all duration-200 ${on ? "left-[21px]" : "left-[3px]"}`} />
    </button>
  );
}

const Soon = () => <span className="rounded-full bg-zinc-200 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-500">Coming soon</span>;

function Heading({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="mb-2">
      <h2 className="text-[22px] font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-zinc-500">{desc}</p>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <div className="mb-3 mt-7 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{children}</div>;
}

const SHORTCUTS: [string, string][] = [
  ["New chat", "Ctrl N"],
  ["Search everything", "Ctrl K"],
  ["Toggle sidebar", "Ctrl B"],
  ["Open settings", "Ctrl ,"],
  ["Zoom in / out / reset", "Ctrl + / - / 0"],
  ["Stop the answer", "Esc"],
];

export function SettingsPage({
  section,
  onSection,
  settings,
  models,
  ollamaOk,
  version,
  update,
  counts,
  onCheckUpdate,
  onInstallUpdate,
  onChange,
  onOpenModels,
}: {
  section: SettingsSection;
  onSection: (s: SettingsSection) => void;
  settings: Settings;
  models: ModelInfo[];
  ollamaOk: boolean | null;
  version: string;
  update: UpdateState;
  counts: { chats: number; notes: number; projects: number };
  onCheckUpdate: () => void;
  onInstallUpdate: () => void;
  onChange: (patch: Partial<Settings>) => void;
  onOpenModels: () => void;
}) {
  const s = settings;
  // Text boxes are saved when you leave them, not on every key.
  const [url, setUrl] = useState(s.ollamaUrl);
  const [prompt, setPrompt] = useState(s.systemPrompt);
  useEffect(() => setUrl(s.ollamaUrl), [s.ollamaUrl]);
  useEffect(() => setPrompt(s.systemPrompt), [s.systemPrompt]);

  const modelSelect = (
    <select className={`${pill} min-w-[200px]`} value={s.defaultModel} onChange={(e) => onChange({ defaultModel: e.target.value })}>
      <option value="">First available model</option>
      {models.map((m) => (
        <option key={m.name} value={m.name}>
          {m.name}
        </option>
      ))}
    </select>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header data-tauri-drag-region className="flex h-14 shrink-0 items-center px-7">
        <h1 className="text-[15px] font-semibold">Settings</h1>
      </header>
      <div className="flex min-h-0 flex-1">
        <nav className="w-[220px] shrink-0 space-y-1 px-4 pt-2">
          {SECTIONS.map((x) => (
            <button
              key={x.id}
              onClick={() => onSection(x.id)}
              className={`flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-left text-sm transition-colors ${section === x.id ? "bg-zinc-200 font-medium" : "hover:bg-zinc-200/60"}`}
            >
              <span className="text-ember-500">{x.icon}</span>
              {x.label}
            </button>
          ))}
        </nav>
        <div className="min-h-0 flex-1 overflow-y-auto px-10 pb-12 pt-2">
          <div className="max-w-[760px]">
            {section === "general" && (
              <>
                <Heading title="General" desc="Basic behaviour of the app." />
                <Row title="Language" desc="Interface and answers">
                  <div className="flex items-center gap-2">
                    <Soon />
                    <select className={pill} disabled value="en">
                      <option value="en">English</option>
                    </select>
                  </div>
                </Row>
                <Row title="Default model" desc="Used for new chats">
                  {modelSelect}
                </Row>
                <Row title="Launch at login" desc="Start Prometheus when Windows starts">
                  <div className="flex items-center gap-3">
                    <Soon />
                    <Toggle on={false} disabled />
                  </div>
                </Row>
                <Row title="Keep running in tray" desc="Closing the window hides it instead of quitting">
                  <div className="flex items-center gap-3">
                    <Soon />
                    <Toggle on={false} disabled />
                  </div>
                </Row>
                <Row title="Sound effects" desc="Soft pixel blips for notifications">
                  <div className="flex items-center gap-3">
                    <Soon />
                    <Toggle on={false} disabled />
                  </div>
                </Row>
                <Label>Keyboard shortcuts</Label>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-200 text-left text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      <th className="px-3 py-2">Action</th>
                      <th className="px-3 py-2">Shortcut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SHORTCUTS.map(([a, k]) => (
                      <tr key={a} className="border-b border-zinc-200">
                        <td className="px-3 py-3">{a}</td>
                        <td className="px-3 py-3">
                          <kbd className="rounded-md border border-zinc-300 px-1.5 py-0.5 text-[11px] text-zinc-500" style={{ fontFamily: "var(--font-mono)" }}>
                            {k}
                          </kbd>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}

            {section === "appearance" && (
              <>
                <Heading title="Appearance" desc="How Prometheus looks. Changes apply right away." />
                <Label>Theme</Label>
                <div className="flex flex-wrap items-center gap-2">
                  {([
                    ["system", "Match system"],
                    ["light", "Light"],
                    ["dark", "Dark"],
                  ] as const).map(([m, label]) => (
                    <button key={m} onClick={() => onChange({ colorMode: m })} className={chip(s.colorMode === m)}>
                      {label}
                    </button>
                  ))}
                  <span className="text-xs text-zinc-500">{s.colorMode === "system" ? `Follows Windows (now ${systemIsDark() ? "dark" : "light"}).` : ""}</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {THEMES.map((f) => {
                    const th = resolveTheme(f.id, s.colorMode);
                    return (
                      <button
                        key={f.id}
                        onClick={() => onChange({ themeId: f.id })}
                        className={`overflow-hidden rounded-2xl border text-left ${s.themeId === f.id ? "border-ember-400 ring-1 ring-ember-400" : "border-zinc-300"}`}
                      >
                        <div className="flex h-14 items-end gap-1 p-2" style={{ background: th.colors.bg }}>
                          <span className="h-5 w-5" style={{ background: th.colors["bg-sidebar"], borderRadius: th.shape["radius-sm"], border: `1px solid ${th.colors.border}` }} />
                          <span className="h-5 w-8" style={{ background: th.colors["user-bubble"], borderRadius: th.shape["radius-sm"] }} />
                          <span className="h-5 w-5" style={{ background: th.colors.accent, borderRadius: th.shape["radius-sm"] }} />
                        </div>
                        <div className="px-3 py-2">
                          <div className="text-sm font-medium">{f.name}</div>
                          <div className="line-clamp-2 text-[11px] leading-snug text-zinc-500">{f.description}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <Label>Icon style</Label>
                <div className="flex gap-2">
                  {([
                    ["line", "Line", "Clean thin lines"],
                    ["pixel", "Pixel", "Chunky pixel art"],
                  ] as const).map(([v, label, hint]) => (
                    <button key={v} onClick={() => onChange({ iconStyle: v })} className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-left ${s.iconStyle === v ? "border-ember-400 bg-ember-500/15" : "border-zinc-300 hover:bg-zinc-200/60"}`}>
                      <span data-icons-preview={v} className="flex items-center gap-1.5 text-ember-500">
                        <PreviewIcons pixel={v === "pixel"} />
                      </span>
                      <span>
                        <span className="block text-sm font-medium">{label}</span>
                        <span className="block text-[11px] text-zinc-500">{hint}</span>
                      </span>
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-zinc-500">Used for the sidebar, buttons and menus everywhere in the app.</p>

                <Label>Accent colour</Label>
                <div className="flex items-center gap-3">
                  <button onClick={() => onChange({ accent: "theme" })} className={chip(s.accent === "theme")}>
                    Theme's own
                  </button>
                  {(Object.keys(ACCENTS) as (keyof typeof ACCENTS)[]).map((a) => (
                    <button
                      key={a}
                      title={a}
                      onClick={() => onChange({ accent: a })}
                      style={{ background: ACCENTS[a][500] }}
                      className={`h-8 w-8 rounded-full ${s.accent === a ? "ring-2 ring-zinc-400 ring-offset-2 ring-offset-white" : ""}`}
                    />
                  ))}
                </div>

                <Label>Fonts</Label>
                <p className="mb-3 text-xs text-zinc-500">The pixel fonts work in any theme. Pick one for normal text, headings and code.</p>
                {([
                  ["font", "Normal text"],
                  ["headingFont", "Headings"],
                  ["codeFont", "Code"],
                ] as const).map(([key, title]) => (
                  <div key={key} className="mb-3">
                    <div className="mb-1 text-xs font-medium text-zinc-500">{title}</div>
                    <div className="grid grid-cols-4 gap-2">
                      {[["theme", "Theme's own", "inherit"], ...Object.entries(FONTS).map(([f, v]) => [f, v.label, v.css])].map(([f, label, css]) => (
                        <button
                          key={f}
                          onClick={() => onChange({ [key]: f } as Partial<Settings>)}
                          style={{ fontFamily: css }}
                          className={`rounded-2xl border px-3 py-2 text-left ${s[key] === f ? "border-ember-400 bg-ember-500/15" : "border-zinc-300"}`}
                        >
                          <div className="text-base leading-none">Aa</div>
                          <div className="mt-1 text-[11px] text-zinc-500" style={{ fontFamily: "var(--font-sans)" }}>
                            {label}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}

                <Label>App icon</Label>
                <div className="grid grid-cols-4 gap-2">
                  {APP_ICONS.map((ic) => (
                    <button key={ic.id} onClick={() => onChange({ appIcon: ic.id })} className={`rounded-2xl border p-2 text-center ${s.appIcon === ic.id ? "border-ember-400 bg-ember-500/15" : "border-zinc-300"}`}>
                      <img src={`/app-icons/${ic.id}.png`} alt="" className="mx-auto h-12 w-12 rounded-md" style={{ imageRendering: "pixelated", background: ic.dark ? "#2a2a2e" : undefined }} />
                      <div className="mt-1 text-[11px] leading-tight text-zinc-500">{ic.label}</div>
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-xs text-zinc-500">Changes the icon on the window and taskbar, and your Desktop and Start menu shortcuts.</p>

                <Label>Zoom</Label>
                <div className="flex items-center gap-3">
                  <input type="range" min={80} max={150} step={5} value={s.zoom} onChange={(e) => onChange({ zoom: Number(e.target.value) })} className="flex-1 accent-ember-500" />
                  <span className="w-12 text-right text-sm tabular-nums">{s.zoom}%</span>
                  <button className={btn} onClick={() => onChange({ zoom: 100 })}>
                    Reset
                  </button>
                </div>

                <Label>Chat</Label>
                <Row title="Thoughts" desc="How a model's thinking is shown above its answer">
                  <div className="flex gap-2">
                    {([false, true] as const).map((o) => (
                      <button key={String(o)} onClick={() => onChange({ thoughtsOpen: o })} className={chip(s.thoughtsOpen === o)}>
                        {o ? "Open" : "Collapsed"}
                      </button>
                    ))}
                  </div>
                </Row>
                <Row title="Chat width">
                  <div className="flex gap-2">
                    {(["narrow", "normal", "wide"] as const).map((w) => (
                      <button key={w} onClick={() => onChange({ chatWidth: w })} className={`${chip(s.chatWidth === w)} capitalize`}>
                        {w}
                      </button>
                    ))}
                  </div>
                </Row>
              </>
            )}

            {section === "models" && (
              <>
                <Heading title="Models" desc="The AI models that run on your computer through Ollama." />
                <Row title="Ollama address" desc="Leave this as is unless you changed Ollama's settings" stack>
                  <div className="flex items-center gap-2">
                    <input
                      className={`${pill} flex-1`}
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      onBlur={() => url.trim() && url !== s.ollamaUrl && onChange({ ollamaUrl: url.trim() })}
                      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                    />
                    {ollamaOk === true && <CheckCircle2 className="shrink-0 text-green-500" size={20} />}
                    {ollamaOk === false && <XCircle className="shrink-0 text-red-500" size={20} />}
                  </div>
                </Row>
                <Row title="Default model" desc="Used for new chats outside projects that set their own">
                  {modelSelect}
                </Row>
                <Row title="Creativity" desc={`Temperature ${s.temperature.toFixed(1)}. Lower is more precise, higher is more creative.`}>
                  <input type="range" min={0} max={1.5} step={0.1} value={s.temperature} onChange={(e) => onChange({ temperature: Number(e.target.value) })} className="w-48 accent-ember-500" />
                </Row>
                <Row title="Memory length" desc="How much of the conversation the model can see. More uses more RAM.">
                  <select className={pill} value={s.numCtx} onChange={(e) => onChange({ numCtx: Number(e.target.value) })}>
                    {[2048, 4096, 8192, 16384, 32768, 65536, 131072].map((n) => (
                      <option key={n} value={n}>
                        {n.toLocaleString()} tokens
                      </option>
                    ))}
                  </select>
                </Row>
                <Row title="System prompt" desc="General instructions added to every chat" stack>
                  <textarea
                    className="min-h-[100px] w-full rounded-2xl border border-zinc-300 bg-white px-4 py-3 text-sm outline-none focus:border-ember-400"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    onBlur={() => prompt !== s.systemPrompt && onChange({ systemPrompt: prompt })}
                  />
                </Row>
                <Label>Installed models</Label>
                <div className="mb-3 flex items-center gap-3">
                  <span className="flex-1 text-sm text-zinc-500">{models.length ? `${models.length} installed` : "No models installed yet."}</span>
                  <button className={btn} onClick={onOpenModels}>
                    <Download size={15} /> Get models
                  </button>
                </div>
                <div className="overflow-hidden rounded-2xl border border-zinc-200">
                  {models.map((m) => (
                    <div key={m.name} className="flex items-center gap-3 border-b border-zinc-200 px-4 py-2.5 text-sm last:border-b-0">
                      <span className="flex-1 truncate font-medium">{m.name}</span>
                      <span className="text-xs text-zinc-500">{[m.parameter_size, m.quantization].filter(Boolean).join(" · ")}</span>
                      <span className="w-16 text-right text-xs text-zinc-500">{(m.size / 1e9).toFixed(1)} GB</span>
                    </div>
                  ))}
                </div>
              </>
            )}

            {section === "memory" && (
              <>
                <Heading title="Memory" desc="Let Prometheus remember things about you between chats." />
                <Row title="Remember across chats" desc="Facts and preferences you share are kept on this computer">
                  <div className="flex items-center gap-3">
                    <Soon />
                    <Toggle on={false} disabled />
                  </div>
                </Row>
                <Row title="What Prometheus remembers" desc="You will be able to read, edit and delete every memory here.">
                  <Soon />
                </Row>
                <p className="mt-4 text-sm text-zinc-500">Memory is not built yet. When it arrives it will be off until you turn it on, and nothing will leave your computer.</p>
              </>
            )}

            {section === "web" && (
              <>
                <Heading title="Web search" desc="Let a model look things up online when you ask it to." />
                <Row title="Allow web search" desc="Adds a Web button to the message box">
                  <div className="flex items-center gap-3">
                    <Soon />
                    <Toggle on={false} disabled />
                  </div>
                </Row>
                <Row title="Search provider" desc="Where searches are sent">
                  <div className="flex items-center gap-2">
                    <Soon />
                    <select className={pill} disabled>
                      <option>Not set</option>
                    </select>
                  </div>
                </Row>
                <p className="mt-4 text-sm text-zinc-500">Web search is not built yet. Until then every answer comes only from the model on your computer.</p>
              </>
            )}

            {section === "data" && (
              <>
                <Heading title="Data and privacy" desc="Everything stays on your computer by default." />
                <Row title="Where answers come from" desc="The address of the model server Prometheus talks to">
                  <PrivacyBadge ollamaUrl={s.ollamaUrl} />
                </Row>
                <Row title="Stored on this computer" desc="Chats, notes, projects and settings live in a local database file">
                  <span className="text-sm text-zinc-500">
                    {counts.chats} chats · {counts.notes} notes · {counts.projects} projects
                  </span>
                </Row>
                <Row title="Telemetry" desc="Prometheus sends no usage data. It only contacts GitHub to check for updates.">
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600">None</span>
                </Row>
                <Row title="Export and delete my data" desc="Save everything to a file or erase it all">
                  <Soon />
                </Row>
              </>
            )}

            {section === "about" && (
              <>
                <Heading title="About and updates" desc={`Prometheus v${version}`} />
                <Row
                  title={`Prometheus v${version}`}
                  desc={
                    update.kind === "idle"
                      ? "Updates are checked automatically when the app starts."
                      : update.kind === "checking"
                        ? "Checking for updates…"
                        : update.kind === "none"
                          ? "You have the latest version."
                          : update.kind === "available"
                            ? `Version ${update.update.version} is ready to install.`
                            : update.kind === "downloading"
                              ? `Downloading update${update.percent != null ? ` (${update.percent}%)` : "…"}`
                              : update.kind === "installing"
                                ? "Installing. Prometheus will restart by itself."
                                : `Could not check for updates: ${update.message}`
                  }
                >
                  {update.kind === "available" ? (
                    <button className={`${btn} !border-transparent bg-ember-500`} style={{ color: "var(--pm-act, #fff)" }} onClick={onInstallUpdate}>
                      <Download size={15} /> Update now
                    </button>
                  ) : update.kind === "downloading" || update.kind === "installing" || update.kind === "checking" ? (
                    <Loader2 className="animate-spin text-zinc-400" size={20} />
                  ) : (
                    <button className={btn} onClick={onCheckUpdate}>
                      <RefreshCw size={15} /> Check for updates
                    </button>
                  )}
                </Row>
                <Row title="Check for updates at start" desc="Looks for a new version each time Prometheus opens">
                  <Toggle on={s.autoUpdate} onChange={(v) => onChange({ autoUpdate: v })} />
                </Row>
                <p className="mt-4 text-sm text-zinc-500">Prometheus runs AI models on your computer through Ollama. Private by default.</p>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A few of the app's icons drawn in one style, so you can see what Line and Pixel look like before choosing. */
function PreviewIcons({ pixel }: { pixel: boolean }) {
  // The real icons switch with the page setting, so these use a scoped override via a wrapper attribute.
  return (
    <span className="preview-icons flex items-center gap-1.5" data-icons={pixel ? "pixel" : "line"}>
      <SearchIcon size={16} />
      <FolderIcon size={16} />
      <PlusIcon size={16} />
      <PencilIcon size={16} />
      <TrashIcon size={16} />
    </span>
  );
}
