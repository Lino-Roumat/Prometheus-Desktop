import { useEffect, useState } from "react";
import { Brain, Check, CheckCircle2, Cpu, Database, Download, Globe, Info, Palette, RefreshCw, Settings2, Volume2, XCircle } from "./icons";
import { Badge, Button, Segmented, SectionLabel, Spinner, Switch } from "./ui";
import { preview } from "../lib/sound";
import type { ModelInfo, Settings } from "../lib/types";
import { ACCENTS, APP_ICONS, FONTS, THEMES, resolveTheme, systemIsDark } from "../lib/appearance";
import type { UpdateState } from "../lib/updater";
import { PrivacyBadge } from "./PrivacyBadge";
import { ProvidersSection } from "./ProvidersSection";
import { modelLabel, privacyOf } from "../lib/providers";
import { Search as SearchIcon, Folder as FolderIcon, Plus as PlusIcon, Trash2 as TrashIcon, Pencil as PencilIcon } from "./icons";

export type SettingsSection = "general" | "appearance" | "models" | "memory" | "web" | "data" | "about";

const SECTIONS: { id: SettingsSection; label: string; icon: React.ReactNode }[] = [
  { id: "general", label: "General", icon: <Settings2 size={17} /> },
  { id: "appearance", label: "Appearance", icon: <Palette size={17} /> },
  { id: "models", label: "Models", icon: <Cpu size={17} /> },
  { id: "memory", label: "Memory", icon: <Brain size={17} /> },
  { id: "web", label: "Web search", icon: <Globe size={17} /> },
  { id: "data", label: "Data and privacy", icon: <Database size={17} /> },
  { id: "about", label: "About and updates", icon: <Info size={17} /> },
];

const chip = (on: boolean) =>
  `press inline-flex h-8 items-center rounded-pill border px-4 text-[13px] font-semibold transition-colors ${on ? "border-ac bg-acs text-ac" : "border-line2 bg-el text-tx hover:bg-hover"}`;
const card = (on: boolean) =>
  `lift overflow-hidden rounded-card border bg-el text-left ${on ? "border-ac shadow-ring" : "border-line hover:border-line2"}`;

function Row({ title, desc, children, stack }: { title: string; desc?: React.ReactNode; children: React.ReactNode; stack?: boolean }) {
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

const Soon = () => <Badge>Coming soon</Badge>;

function Heading({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-[22px] font-semibold tracking-[-0.01em] text-tx">{title}</h2>
      <p className="mt-1 text-[14px] text-mu">{desc}</p>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <SectionLabel className="mb-3 mt-8">{children}</SectionLabel>;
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
  const dark = document.documentElement.classList.contains("dark");
  // Text boxes are saved when you leave them, not on every key.
  const [url, setUrl] = useState(s.ollamaUrl);
  const [prompt, setPrompt] = useState(s.systemPrompt);
  useEffect(() => setUrl(s.ollamaUrl), [s.ollamaUrl]);
  useEffect(() => setPrompt(s.systemPrompt), [s.systemPrompt]);

  const modelSelect = (
    <select className="field min-w-[220px]" value={s.defaultModel} onChange={(e) => onChange({ defaultModel: e.target.value })}>
      <option value="">First available model</option>
      {models.map((m) => (
        <option key={m.name} value={m.name}>
          {modelLabel(m)}
        </option>
      ))}
    </select>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header data-tauri-drag-region className="flex h-14 shrink-0 items-center px-7">
        <h1 data-tauri-drag-region className="text-[15px] font-semibold text-tx">Settings</h1>
      </header>
      <div className="flex min-h-0 flex-1">
        <nav className="w-[232px] shrink-0 space-y-0.5 px-4 pt-1">
          {SECTIONS.map((x) => (
            <button
              key={x.id}
              onClick={() => onSection(x.id)}
              aria-current={section === x.id ? "page" : undefined}
              className={`group flex h-9 w-full items-center gap-3 whitespace-nowrap rounded-item px-3 text-left text-[14px] transition-colors duration-100 ${section === x.id ? "bg-active font-semibold text-tx" : "text-tx hover:bg-hover"}`}
            >
              <span className="flex h-[18px] w-[18px] items-center justify-center text-ac transition-transform duration-200 group-active:scale-90">{x.icon}</span>
              {x.label}
            </button>
          ))}
        </nav>
        <div className="min-h-0 flex-1 overflow-y-auto px-10 pb-16 pt-1">
          <div key={section} className="max-w-[760px] animate-page-in">
            {section === "general" && (
              <>
                <Heading title="General" desc="Basic behaviour of the app." />
                <Row title="Language" desc="Interface and answers">
                  <div className="flex items-center gap-2">
                    <Soon />
                    <select className="field w-40" disabled value="en">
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
                    <Switch on={false} disabled />
                  </div>
                </Row>
                <Row title="Keep running in tray" desc="Closing the window hides it instead of quitting">
                  <div className="flex items-center gap-3">
                    <Soon />
                    <Switch on={false} disabled />
                  </div>
                </Row>
                <Row title="Sound effects" desc="Soft pixel blips when you send, when an answer is ready, and on errors">
                  <Button variant="ghost" size="sm" icon={<Volume2 size={14} />} onClick={() => preview("done")}>
                    Preview
                  </Button>
                  <Switch label="Sound effects" on={s.sounds !== false} onChange={(v) => onChange({ sounds: v })} />
                </Row>
                <Label>Keyboard shortcuts</Label>
                <div className="overflow-hidden rounded-card border border-line bg-el">
                  {SHORTCUTS.map(([a, k]) => (
                    <div key={a} className="flex h-11 items-center justify-between border-b border-line px-4 text-[13.5px] last:border-b-0">
                      <span className="text-tx">{a}</span>
                      <span className="flex items-center gap-1">
                        {k.split(" ").map((part, i) => (part === "/" ? <span key={i} className="px-0.5 text-fa">/</span> : <kbd key={i}>{part}</kbd>))}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}

            {section === "appearance" && (
              <>
                <Heading title="Appearance" desc="How Prometheus looks. Changes apply right away." />
                <Label>Theme</Label>
                <div className="flex flex-wrap items-center gap-3">
                  <Segmented
                    value={s.colorMode}
                    onChange={(m) => onChange({ colorMode: m })}
                    options={[
                      { value: "system", label: "Match system" },
                      { value: "light", label: "Light" },
                      { value: "dark", label: "Dark" },
                    ]}
                  />
                  {s.colorMode === "system" && <span className="text-[12.5px] text-mu">Follows Windows (now {systemIsDark() ? "dark" : "light"}).</span>}
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
                  {THEMES.map((f) => {
                    const th = resolveTheme(f.id, s.colorMode);
                    const on = s.themeId === f.id;
                    return (
                      <button key={f.id} onClick={() => onChange({ themeId: f.id })} aria-pressed={on} className={card(on)}>
                        <div className="relative flex h-16 items-end gap-1.5 border-b border-line p-3" style={{ background: th.colors.bg }}>
                          <span className="h-6 w-6" style={{ background: th.colors["bg-sidebar"], borderRadius: th.shape["radius-sm"], border: `1px solid ${th.colors.border}` }} />
                          <span className="h-6 w-10" style={{ background: th.colors["user-bubble"], borderRadius: th.shape["radius-sm"] }} />
                          <span className="h-6 w-6" style={{ background: th.colors.accent, borderRadius: th.shape["radius-sm"] }} />
                          {on && (
                            <span className="absolute right-2.5 top-2.5 flex h-5 w-5 animate-pop-in items-center justify-center rounded-pill bg-ac text-act">
                              <Check size={12} strokeWidth={3} />
                            </span>
                          )}
                        </div>
                        <div className="px-3.5 py-2.5">
                          <div className="text-[13.5px] font-semibold text-tx">{f.name}</div>
                          <div className="mt-0.5 line-clamp-2 min-h-[2.1rem] text-[11.5px] leading-snug text-mu">{f.description}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <Label>Icon style</Label>
                <div className="grid grid-cols-2 gap-3">
                  {([
                    ["line", "Line", "Clean thin lines"],
                    ["pixel", "Pixel", "Chunky pixel art"],
                  ] as const).map(([v, label, hint]) => (
                    <button key={v} onClick={() => onChange({ iconStyle: v })} aria-pressed={s.iconStyle === v} className={`${card(s.iconStyle === v)} flex h-16 items-center gap-4 px-4`}>
                      <span data-icons-preview={v} className="flex items-center text-ac">
                        <PreviewIcons pixel={v === "pixel"} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[13.5px] font-semibold text-tx">{label}</span>
                        <span className="block text-[12px] text-mu">{hint}</span>
                      </span>
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[12.5px] text-mu">Used for the sidebar, buttons and menus everywhere in the app.</p>

                <Label>Accent colour</Label>
                <div className="flex flex-wrap items-center gap-3">
                  <button onClick={() => onChange({ accent: "theme" })} className={chip(s.accent === "theme")}>
                    Theme's own
                  </button>
                  {(Object.keys(ACCENTS) as (keyof typeof ACCENTS)[]).map((a) => {
                    const on = s.accent === a;
                    const col = ACCENTS[a][dark ? "dark" : "light"];
                    return (
                      <button
                        key={a}
                        title={ACCENTS[a].label}
                        aria-label={`${ACCENTS[a].label} accent`}
                        aria-pressed={on}
                        onClick={() => onChange({ accent: a })}
                        className="group/sw press flex flex-col items-center gap-1.5"
                      >
                        <span
                          className={`flex h-8 w-8 items-center justify-center rounded-pill transition-transform duration-200 group-hover/sw:scale-110 ${on ? "shadow-[0_0_0_2px_var(--pm-bg),0_0_0_4px_var(--pm-tx)]" : ""}`}
                          style={{ background: col }}
                        >
                          {on && <Check size={14} strokeWidth={3} className="text-white" />}
                        </span>
                        <span className={`text-[11px] ${on ? "font-semibold text-tx" : "text-mu"}`}>{ACCENTS[a].label}</span>
                      </button>
                    );
                  })}
                </div>

                <Label>Fonts</Label>
                <p className="-mt-1 mb-3 text-[12.5px] text-mu">The pixel fonts work in any theme. Pick one for normal text, headings and code.</p>
                {([
                  ["font", "Normal text"],
                  ["headingFont", "Headings"],
                  ["codeFont", "Code"],
                ] as const).map(([key, title]) => (
                  <div key={key} className="mb-4">
                    <div className="mb-2 text-[13px] font-semibold text-tx">{title}</div>
                    <div className="grid grid-cols-4 gap-2">
                      {[["theme", "Theme's own", "inherit"], ...Object.entries(FONTS).map(([f, v]) => [f, v.label, v.css])].map(([f, label, css]) => (
                        <button key={f} onClick={() => onChange({ [key]: f } as Partial<Settings>)} aria-pressed={s[key] === f} className={`${card(s[key] === f)} px-3.5 py-2.5`}>
                          <div className="text-[17px] leading-none text-tx" style={{ fontFamily: css }}>
                            Aa
                          </div>
                          <div className="mt-1.5 truncate text-[11.5px] text-mu">{label}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}

                <Label>App icon</Label>
                <div className="grid grid-cols-4 gap-3">
                  {APP_ICONS.map((ic) => (
                    <button key={ic.id} onClick={() => onChange({ appIcon: ic.id })} aria-pressed={s.appIcon === ic.id} className={`${card(s.appIcon === ic.id)} flex flex-col items-center px-2 pb-2.5 pt-3`}>
                      <span className={`flex h-14 w-14 items-center justify-center rounded-ctl ${ic.dark ? "bg-code" : ""}`}>
                        <img src={`/app-icons/${ic.id}.png`} alt="" className="h-12 w-12 [image-rendering:pixelated]" draggable={false} />
                      </span>
                      <span className="mt-1.5 text-center text-[11.5px] leading-tight text-mu">{ic.label}</span>
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[12.5px] text-mu">Changes the icon on the window and taskbar, and your Desktop and Start menu shortcuts.</p>

                <Label>Display</Label>
                <div>
                  <Row title="Zoom" desc="Makes everything bigger or smaller">
                    <input type="range" min={80} max={150} step={5} value={s.zoom} onChange={(e) => onChange({ zoom: Number(e.target.value) })} className="w-44" aria-label="Zoom" />
                    <span className="w-11 text-right text-[13px] font-semibold tabular-nums text-tx">{s.zoom}%</span>
                    <Button size="sm" variant="secondary" disabled={s.zoom === 100} onClick={() => onChange({ zoom: 100 })}>
                      Reset
                    </Button>
                  </Row>
                  <Row title="Animations" desc="Page, menu and message motion. Windows' reduce-motion setting also turns it off.">
                    <Switch label="Animations" on={s.animations !== false} onChange={(v) => onChange({ animations: v })} />
                  </Row>
                  <Row title="Thoughts" desc="How a model's thinking is shown above its answer">
                    <Segmented
                      size="sm"
                      value={s.thoughtsOpen ? "open" : "collapsed"}
                      onChange={(v) => onChange({ thoughtsOpen: v === "open" })}
                      options={[
                        { value: "collapsed", label: "Collapsed" },
                        { value: "open", label: "Open" },
                      ]}
                    />
                  </Row>
                  <Row title="Chat width" desc="How wide messages are in the chat">
                    <Segmented
                      size="sm"
                      value={s.chatWidth}
                      onChange={(v) => onChange({ chatWidth: v })}
                      options={[
                        { value: "narrow", label: "Narrow" },
                        { value: "normal", label: "Normal" },
                        { value: "wide", label: "Wide" },
                      ]}
                    />
                  </Row>
                </div>
              </>
            )}

            {section === "models" && (
              <>
                <Heading title="Models" desc="Models on your computer through Ollama, and optional cloud providers." />
                <Row title="Ollama address" desc="Leave this as is unless you changed Ollama's settings" stack>
                  <div className="flex items-center gap-2">
                    <input
                      className="field flex-1"
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      onBlur={() => url.trim() && url !== s.ollamaUrl && onChange({ ollamaUrl: url.trim() })}
                      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                    />
                    {ollamaOk === true && <Badge tone="ok" icon={<CheckCircle2 size={13} />}>Connected</Badge>}
                    {ollamaOk === false && <Badge tone="err" icon={<XCircle size={13} />}>Not found</Badge>}
                  </div>
                </Row>
                <Row title="Default model" desc="Used for new chats outside projects that set their own">
                  {modelSelect}
                </Row>
                <Row title="Creativity" desc={`Temperature ${s.temperature.toFixed(1)}. Lower is more precise, higher is more creative.`}>
                  <input type="range" min={0} max={1.5} step={0.1} value={s.temperature} onChange={(e) => onChange({ temperature: Number(e.target.value) })} className="w-48" aria-label="Creativity" />
                </Row>
                <Row title="Memory length" desc="How much of the conversation the model can see. More uses more RAM.">
                  <select className="field w-44" value={s.numCtx} onChange={(e) => onChange({ numCtx: Number(e.target.value) })}>
                    {[2048, 4096, 8192, 16384, 32768, 65536, 131072].map((n) => (
                      <option key={n} value={n}>
                        {n.toLocaleString()} tokens
                      </option>
                    ))}
                  </select>
                </Row>
                <Row title="System prompt" desc="General instructions added to every chat" stack>
                  <textarea
                    className="field min-h-[110px]"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    onBlur={() => prompt !== s.systemPrompt && onChange({ systemPrompt: prompt })}
                  />
                </Row>
                <Label>Cloud and other providers</Label>
                <ProvidersSection providers={s.providers} onChange={(providers) => onChange({ providers })} />
                <Label>Installed models</Label>
                <div className="mb-3 flex items-center gap-3">
                  <span className="flex-1 text-[13px] text-mu">{models.filter((m) => !m.cloud).length ? `${models.filter((m) => !m.cloud).length} installed` : "No models installed yet."}</span>
                  <Button variant="secondary" icon={<Download size={15} />} onClick={onOpenModels}>
                    Get models
                  </Button>
                </div>
                {models.some((m) => !m.cloud) && (
                  <div className="overflow-hidden rounded-card border border-line bg-el">
                    {models.filter((m) => !m.cloud).map((m) => (
                      <div key={m.name} className="flex h-11 items-center gap-3 border-b border-line px-4 text-[13.5px] last:border-b-0">
                        <Cpu size={15} className="shrink-0 text-fa" />
                        <span className="min-w-0 flex-1 truncate font-semibold">{m.name}</span>
                        <span className="text-[12px] text-mu">{[m.parameter_size, m.quantization].filter(Boolean).join(" · ")}</span>
                        <span className="w-16 text-right text-[12px] tabular-nums text-mu">{(m.size / 1e9).toFixed(1)} GB</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {section === "memory" && (
              <>
                <Heading title="Memory" desc="Let Prometheus remember things about you between chats." />
                <Row title="Remember across chats" desc="Facts and preferences you share are kept on this computer">
                  <div className="flex items-center gap-3">
                    <Soon />
                    <Switch on={false} disabled />
                  </div>
                </Row>
                <Row title="What Prometheus remembers" desc="You will be able to read, edit and delete every memory here.">
                  <Soon />
                </Row>
                <p className="mt-4 text-[13px] leading-relaxed text-mu">Memory is not built yet. When it arrives it will be off until you turn it on, and nothing will leave your computer.</p>
              </>
            )}

            {section === "web" && (
              <>
                <Heading title="Web search" desc="Let a model look things up online when you ask it to." />
                <Row title="Allow web search" desc="Adds a Web button to the message box">
                  <div className="flex items-center gap-3">
                    <Soon />
                    <Switch on={false} disabled />
                  </div>
                </Row>
                <Row title="Search provider" desc="Where searches are sent">
                  <div className="flex items-center gap-2">
                    <Soon />
                    <select className="field w-40" disabled>
                      <option>Not set</option>
                    </select>
                  </div>
                </Row>
                <p className="mt-4 text-[13px] leading-relaxed text-mu">Web search is not built yet. Until then every answer comes only from the model you picked.</p>
              </>
            )}

            {section === "data" && (
              <>
                <Heading title="Data and privacy" desc="Everything stays on your computer by default." />
                <Row title="Where answers come from" desc="The address of the model server Prometheus talks to">
                  <PrivacyBadge privacy={privacyOf(null, s.ollamaUrl)} />
                </Row>
                <Row title="Cloud providers" desc="Chats with a cloud model are sent to that provider. Chats with Ollama models never leave this PC.">
                  {s.providers.length === 0 ? (
                    <Badge tone="ok">None connected</Badge>
                  ) : (
                    <span className="text-[13px] text-mu" data-testid="cloud-summary">{s.providers.map((p) => p.name).join(", ")}</span>
                  )}
                </Row>
                <Row title="Stored on this computer" desc="Chats, notes, projects and settings live in a local database file">
                  <span className="text-[13px] tabular-nums text-mu">
                    {counts.chats} chats · {counts.notes} notes · {counts.projects} projects
                  </span>
                </Row>
                <Row title="Telemetry" desc="Prometheus sends no usage data. It only contacts GitHub to check for updates, and any provider you connect.">
                  <Badge tone="ok">None</Badge>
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
                    <Button variant="primary" icon={<Download size={15} />} onClick={onInstallUpdate}>
                      Update now
                    </Button>
                  ) : update.kind === "downloading" || update.kind === "installing" || update.kind === "checking" ? (
                    <Spinner size={20} />
                  ) : (
                    <Button variant="secondary" icon={<RefreshCw size={15} />} onClick={onCheckUpdate}>
                      Check for updates
                    </Button>
                  )}
                </Row>
                <Row title="Check for updates at start" desc="Looks for a new version each time Prometheus opens">
                  <Switch label="Check for updates at start" on={s.autoUpdate} onChange={(v) => onChange({ autoUpdate: v })} />
                </Row>
                <p className="mt-4 text-[13px] text-mu">Prometheus runs AI models on your computer through Ollama. Private by default. Cloud providers are optional and only used when you pick one of their models.</p>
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
