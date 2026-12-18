import { useMemo, useState } from "react";
import {
  ChevronRight,
  Folder as FolderIcon,
  FolderInput,
  FolderPlus,
  Download,
  MoreHorizontal,
  Pencil,
  PanelLeftClose,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings as SettingsIcon,
  Smile,
  Trash2,
  X,
  Brain,
} from "./icons";
import type { Chat, Folder, Project } from "../lib/types";
import { ContextMenu, type CtxItem } from "./ContextMenu";
import { IconPicker } from "./IconPicker";
import type { NavProps } from "./TopBar";
import { Mascot } from "./Mascot";
import { NavGlyph } from "./NavGlyph";
import { BrandLockup, CollapseIcon, ExpandIcon, SparkMark, ProjectsIcon } from "./comet";
import { IconBtn } from "./ui";

type MenuTarget = { kind: "chat"; chat: Chat } | { kind: "folder"; folder: Folder } | { kind: "project"; project: Project } | { kind: "bg" };

const rowCls = (active: boolean) =>
  `group relative flex h-8 cursor-pointer select-none items-center gap-2 rounded-ctl pl-2.5 pr-1 text-[13.5px] transition-colors duration-100 ${
    active ? "bg-active font-medium text-ac" : "text-tx/85 hover:bg-hover hover:text-tx"
  }`;

const inputRowCls = "h-8 w-full rounded-item border border-ac bg-el px-3 text-[13.5px] outline-none shadow-ring";

function NavItem({
  icon,
  label,
  active,
  onClick,
  trailing,
  testId,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onClick: () => void;
  trailing?: React.ReactNode;
  testId?: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      data-testid={testId}
      className={`group flex h-9 w-full items-center gap-3 rounded-ctl px-2.5 text-[14px] transition-colors duration-150 ${
        active ? "bg-active font-semibold text-ac" : "text-tx hover:bg-hover"
      }`}
    >
      <span className={`flex h-5 w-5 items-center justify-center ${active ? "text-ac" : "text-mu group-hover:text-tx"}`}>{icon}</span>
      <span className="flex-1 truncate text-left">{label}</span>
      {trailing}
    </button>
  );
}

/** Collapsed sidebar: a 64 px rail of icons with names and tooltips. */
function RailButton({ icon, label, active, onClick, kbd, testId }: { icon: React.ReactNode; label: string; active?: boolean; onClick: () => void; kbd?: string; testId?: string }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      data-testid={testId}
      className={`group relative flex h-10 w-10 items-center justify-center rounded-ctl transition-colors duration-150 ${active ? "bg-active text-tx" : "text-mu hover:bg-hover hover:text-tx"}`}
    >
      {icon}
      <span role="tooltip" className="pointer-events-none absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-item bg-inv px-2 py-1 text-[12px] font-medium text-invt opacity-0 shadow-pop transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
        {label}{kbd ? <span className="ml-1.5 opacity-70">{kbd}</span> : null}
      </span>
    </button>
  );
}

const SectionTitle = ({ children }: { children: React.ReactNode }) => (
  <div className="px-2.5 pb-1 pt-3 text-[12px] font-semibold text-fa">{children}</div>
);

export function Sidebar(props: {
  chats: Chat[];
  projects: Project[];
  folders: Folder[];
  activeChatId: string | null;
  activeProjectId: string | null;
  onOpenSearch: () => void;
  onOpenProjects: () => void;
  onNewChat: () => void;
  onSelectChat: (c: Chat) => void;
  onSelectProject: (p: Project | null) => void;
  onNewProject: () => void;
  onEditProject: (p: Project) => void;
  onRenameChat: (c: Chat, title: string) => void;
  onDeleteChat: (c: Chat) => void;
  onTogglePin: (c: Chat) => void;
  /** Turn long-term memory on or off for one chat (null when memory is off for every chat in Settings). */
  onToggleMemory?: ((c: Chat) => void) | null;
  onMoveChat: (c: Chat, folderId: string | null) => void;
  onCreateFolder: (name: string, chatId: string | null) => void;
  onRenameFolder: (f: Folder, name: string) => void;
  onDeleteFolder: (f: Folder) => void;
  onToggleFolder: (f: Folder) => void;
  onSetChatIcon: (c: Chat, icon: string | null) => void;
  onSetProjectIcon: (p: Project, icon: string | null) => void;
  onOpenSettings: () => void;
  onHideSidebar: () => void;
  version: string;
  view: "chat" | "notes" | "knowledge" | "projects" | "project" | "creations" | "settings";
  onOpenKnowledge: () => void;
  onOpenCreations: () => void;
  nav: NavProps;
  /** which engine is in use and whether it is ready, e.g. "llama.cpp connected" */
  engine: { label: string; tone: "ok" | "busy" | "idle" };
  onOpenEngines: () => void;
  updateVersion: string | null;
  onUpdate: () => void;
  onShowChats: () => void;
  /** 64 px icon rail instead of the full sidebar */
  collapsed?: boolean;
  onCollapse: () => void;
  onExpand: () => void;
}) {
  const [newFolder, setNewFolder] = useState<{ chatId: string | null; name: string } | null>(null);
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [renamingChat, setRenamingChat] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [menu, setMenu] = useState<{ x: number; y: number; target: MenuTarget } | null>(null);
  const [iconFor, setIconFor] = useState<{ chat?: Chat; project?: Project } | null>(null);

  const activeProject = props.projects.find((p) => p.id === props.activeProjectId) ?? null;

  const scoped = useMemo(() => {
    let list = props.chats;
    if (props.activeProjectId) list = list.filter((c) => c.project_id === props.activeProjectId);
    return list;
  }, [props.chats, props.activeProjectId]);

  const pinned = scoped.filter((c) => c.pinned);
  const folderIds = new Set(props.folders.map((f) => f.id));
  const loose = scoped.filter((c) => !c.pinned && (!c.folder_id || !folderIds.has(c.folder_id)));
  const openMenu = (e: React.MouseEvent, target: MenuTarget) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: e.clientX, y: e.clientY, target });
  };

  const startNewFolder = (chatId: string | null) => setNewFolder({ chatId, name: "" });
  const submitFolder = () => {
    const n = (newFolder?.name ?? "").trim();
    if (n) props.onCreateFolder(n, newFolder?.chatId ?? null);
    setNewFolder(null);
  };

  const menuItems = (t: MenuTarget): CtxItem[] => {
    if (t.kind === "chat") {
      const c = t.chat;
      return [
        { label: "Rename", icon: <Pencil size={14} />, onClick: () => { setEditText(c.title); setRenamingChat(c.id); } },
        { label: c.pinned ? "Unpin" : "Pin", icon: c.pinned ? <PinOff size={14} /> : <Pin size={14} />, onClick: () => props.onTogglePin(c) },
        { label: "Change icon…", icon: <Smile size={14} />, onClick: () => setIconFor({ chat: c }) },
        ...(props.onToggleMemory ? [{ label: "Memory in this chat", icon: <Brain size={14} />, checked: c.memory_disabled !== 1, onClick: () => props.onToggleMemory?.(c) } as CtxItem] : []),
        {
          label: "Move to folder",
          icon: <FolderInput size={14} />,
          sub: [
            ...(c.folder_id && folderIds.has(c.folder_id) ? [{ label: "No folder", onClick: () => props.onMoveChat(c, null) } as CtxItem] : []),
            ...props.folders.map(
              (f): CtxItem => ({ label: f.name, icon: <FolderIcon size={13} />, checked: c.folder_id === f.id, onClick: () => props.onMoveChat(c, f.id) }),
            ),
            ...(props.folders.length || (c.folder_id && folderIds.has(c.folder_id)) ? (["divider"] as CtxItem[]) : []),
            { label: "Create folder…", icon: <FolderPlus size={13} />, onClick: () => startNewFolder(c.id) },
          ],
        },
        "divider",
        { label: "Delete", icon: <Trash2 size={14} />, danger: true, onClick: () => props.onDeleteChat(c) },
      ];
    }
    if (t.kind === "folder") {
      const f = t.folder;
      return [
        { label: "Rename", icon: <Pencil size={14} />, onClick: () => { setEditText(f.name); setRenamingFolder(f.id); } },
        "divider",
        { label: "Delete folder", icon: <Trash2 size={14} />, danger: true, onClick: () => props.onDeleteFolder(f) },
      ];
    }
    if (t.kind === "project") {
      const p = t.project;
      return [
        { label: "Open project chats", icon: <ProjectsIcon size={14} />, onClick: () => props.onSelectProject(p) },
        { label: "Edit project…", icon: <Pencil size={14} />, onClick: () => props.onEditProject(p) },
        { label: "Change icon…", icon: <Smile size={14} />, onClick: () => setIconFor({ project: p }) },
      ];
    }
    return [
      { label: "New conversation", icon: <Plus size={14} />, onClick: props.onNewChat },
      { label: "New project", icon: <ProjectsIcon size={14} />, onClick: props.onNewProject },
      { label: "Create folder", icon: <FolderPlus size={14} />, onClick: () => startNewFolder(null) },
      { label: "Search", icon: <Search size={14} />, onClick: props.onOpenSearch },
      "divider",
      { label: "Hide sidebar", icon: <PanelLeftClose size={14} />, onClick: props.onHideSidebar },
      { label: "Options", icon: <SettingsIcon size={14} />, onClick: props.onOpenSettings },
    ];
  };

  const moreBtn = (target: MenuTarget, show = false) => (
    <button
      aria-label="More"
      title="More"
      className={`press flex h-6 w-6 shrink-0 items-center justify-center rounded-item text-mu hover:bg-active hover:text-tx ${show ? "" : "absolute right-1 bg-hover opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}`}
      onClick={(e) => {
        e.stopPropagation();
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        setMenu({ x: r.left, y: r.bottom + 4, target });
      }}
    >
      <MoreHorizontal size={15} />
    </button>
  );

  const chatRow = (c: Chat) =>
    renamingChat === c.id ? (
      <input
        key={c.id}
        autoFocus
        value={editText}
        onChange={(e) => setEditText(e.target.value)}
        onBlur={() => {
          setRenamingChat(null);
          if (editText.trim() && editText.trim() !== c.title) props.onRenameChat(c, editText.trim());
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setRenamingChat(null);
        }}
        className={inputRowCls}
      />
    ) : (
      <div
        key={c.id}
        className={rowCls(props.view === "chat" && c.id === props.activeChatId)}
        onClick={() => props.onSelectChat(c)}
        onContextMenu={(e) => openMenu(e, { kind: "chat", chat: c })}
      >
        {c.icon ? <span className="flex w-4 shrink-0 justify-center text-[14px] leading-none">{c.icon}</span> : c.pinned ? <Pin size={13} className="shrink-0 text-fa" /> : null}
        <span className="min-w-0 flex-1 truncate">{c.title}</span>
        {moreBtn({ kind: "chat", chat: c }, menu?.target.kind === "chat" && menu.target.chat.id === c.id)}
      </div>
    );

  const folderBlock = (f: Folder) => {
    const inFolder = scoped.filter((c) => !c.pinned && c.folder_id === f.id);
    const open = !f.collapsed;
    return (
      <div key={f.id}>
        {renamingFolder === f.id ? (
          <input
            autoFocus
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            onBlur={() => {
              if (editText.trim()) props.onRenameFolder(f, editText.trim());
              setRenamingFolder(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") setRenamingFolder(null);
            }}
            className={inputRowCls}
          />
        ) : (
          <div onClick={() => props.onToggleFolder(f)} onContextMenu={(e) => openMenu(e, { kind: "folder", folder: f })} className={rowCls(false)}>
            <ChevronRight size={14} className={`shrink-0 text-fa transition-transform duration-200 ${open ? "rotate-90" : ""}`} />
            <FolderIcon size={15} className="shrink-0 text-mu" />
            <span className="min-w-0 flex-1 truncate">{f.name}</span>
            <span className="flex w-6 justify-center text-[11.5px] tabular-nums text-fa group-hover:hidden">{inFolder.length || ""}</span>
            <span className="hidden group-hover:block">{moreBtn({ kind: "folder", folder: f }, true)}</span>
          </div>
        )}
        {open && inFolder.length > 0 && <div className="ml-[1.1rem] mt-0.5 animate-fade-in space-y-0.5 border-l border-line pl-1.5">{inFolder.map(chatRow)}</div>}
      </div>
    );
  };

  const projectsActive = props.view === "projects" || props.view === "project" || (props.view === "chat" && !!props.activeProjectId);
  const knowledgeActive = props.view === "notes" || props.view === "knowledge";

  if (props.collapsed) {
    return (
      <aside aria-label="Sidebar" data-testid="sidebar-rail" className="flex h-full w-full select-none flex-col items-center bg-side pb-3 text-tx">
        <div data-tauri-drag-region className="flex h-12 w-full shrink-0 items-center justify-center">
          <SparkMark size={34} className="text-tx" />
        </div>
        <RailButton icon={<ExpandIcon size={19} />} label="Expand sidebar" kbd="Ctrl B" onClick={props.onExpand} testId="sidebar-expand" />
        <nav className="flex flex-col items-center gap-1" aria-label="Main">
          <RailButton icon={<NavGlyph name="SquarePen" />} label={activeProject ? `New chat in ${activeProject.name}` : "New chat"} kbd="Ctrl N" onClick={props.onNewChat} />
          <RailButton icon={<NavGlyph name="Search" />} label="Search" kbd="Ctrl K" onClick={props.onOpenSearch} />
          <RailButton icon={<ProjectsIcon size={19} />} label="Projects" active={projectsActive} onClick={props.onOpenProjects} />
          <RailButton icon={<NavGlyph name="Library" />} label="Knowledge" active={knowledgeActive} onClick={props.onOpenKnowledge} />
          <RailButton icon={<NavGlyph name="Sparkles" />} label="Creations" active={props.view === "creations"} onClick={props.onOpenCreations} />
        </nav>
        <div className="flex-1" data-tauri-drag-region />
        {props.updateVersion && <RailButton icon={<Download size={19} />} label={`Update ready: v${props.updateVersion}`} onClick={props.onUpdate} />}
        {props.engine.tone !== "ok" && (
          <RailButton icon={<span className={`h-2 w-2 rounded-pill ${props.engine.tone === "busy" ? "animate-pulse bg-fa" : "bg-warn"}`} />} label={props.engine.label} onClick={props.onOpenEngines} testId="engine-status" />
        )}
        <RailButton icon={<NavGlyph name="Settings2" />} label="Settings" active={props.view === "settings"} onClick={props.onOpenSettings} />
      </aside>
    );
  }

  return (
    <aside aria-label="Sidebar" className="flex h-full w-full select-none flex-col bg-side text-tx" onContextMenu={(e) => openMenu(e, { kind: "bg" })}>
      <div data-tauri-drag-region className="flex h-12 shrink-0 items-center gap-2 pl-4 pr-2" data-testid="sidebar-header">
        <BrandLockup />
        <div className="flex-1 self-stretch" data-tauri-drag-region />
        <IconBtn label="Collapse sidebar" tip="bottom" onClick={props.onCollapse} testId="sidebar-collapse">
          <CollapseIcon size={18} />
        </IconBtn>
      </div>

      <nav className="space-y-0.5 px-3 pt-1" aria-label="Main">
        <NavItem active={props.view === "chat" && !props.activeChatId} icon={<NavGlyph name="SquarePen" />} label={activeProject ? `New chat in ${activeProject.name}` : "New chat"} onClick={props.onNewChat} testId="nav-new-chat" />
        <NavItem icon={<NavGlyph name="Search" />} label="Search" onClick={props.onOpenSearch} trailing={<kbd>Ctrl K</kbd>} />
        <NavItem icon={<ProjectsIcon size={19} />} label="Projects" active={projectsActive} onClick={props.onOpenProjects} />
        <NavItem icon={<NavGlyph name="Library" />} label="Knowledge" active={knowledgeActive} onClick={props.onOpenKnowledge} />
        <NavItem icon={<NavGlyph name="Sparkles" />} label="Creations" active={props.view === "creations"} onClick={props.onOpenCreations} />
      </nav>


      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 [scrollbar-width:thin]" data-testid="chat-history">
        {activeProject && (
          <div className="mt-3 flex h-9 animate-fade-in items-center gap-2 rounded-ctl border border-line bg-el pl-2.5 pr-1 text-[13px] text-tx" data-testid="project-scope">
            {activeProject.icon ? <span className="flex w-5 justify-center text-[14px] leading-none">{activeProject.icon}</span> : <ProjectsIcon size={16} className="text-ac" />}
            <span className="min-w-0 flex-1 truncate font-semibold">{activeProject.name}</span>
            <button
              onClick={() => props.onSelectProject(null)}
              aria-label="Show all chats"
              title="Show all chats"
              className="press flex h-7 w-7 shrink-0 items-center justify-center rounded-item text-mu hover:bg-hover hover:text-tx"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {newFolder && (
          <input
            autoFocus
            value={newFolder.name}
            onChange={(e) => setNewFolder({ ...newFolder, name: e.target.value })}
            onBlur={submitFolder}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitFolder();
              if (e.key === "Escape") setNewFolder(null);
            }}
            placeholder="Folder name"
            className={inputRowCls + " mt-3"}
          />
        )}
        {pinned.length > 0 && (
          <section aria-label="Pinned chats">
            <SectionTitle>Pinned</SectionTitle>
            <div className="space-y-0.5">{pinned.map(chatRow)}</div>
          </section>
        )}
        {(props.folders.length > 0 || loose.length > 0) && (
          <section aria-label="Recent chats">
            <SectionTitle>Recent</SectionTitle>
            <div className="space-y-0.5">
              {props.folders.map(folderBlock)}
              {loose.map(chatRow)}
            </div>
          </section>
        )}
        {scoped.length === 0 && (
          <div className="px-3 py-8 text-center text-[12.5px] leading-relaxed text-fa">
            {activeProject ? "No chats in this project yet." : "No chats yet."}
            <br />
            Right-click here for more options.
          </div>
        )}
      </div>

      <div className="space-y-0.5 px-3 pb-3 pt-2">
        {props.updateVersion && (
          <button
            onClick={props.onUpdate}
            className="press group mb-1.5 flex h-11 w-full animate-rise-in items-center gap-2.5 rounded-ctl border border-line bg-el pl-2 pr-3 text-left text-[13px] font-semibold text-tx hover:bg-hover"
          >
            <Mascot state="celebrate" size={28} />
            <span className="min-w-0 flex-1 truncate">Update ready: v{props.updateVersion}</span>
            <Download size={15} className="shrink-0 transition-transform duration-200 group-hover:translate-y-0.5" />
          </button>
        )}
        {props.engine.tone !== "ok" ? (
          // Only shown when there is something to do: no permanent connection status row.
          <button
            type="button"
            onClick={props.onOpenEngines}
            title="Engines on this PC"
            className="flex h-8 w-full items-center gap-2.5 rounded-ctl px-2.5 text-left text-[12.5px] text-mu hover:bg-hover hover:text-tx"
            data-testid="engine-status"
            data-tone={props.engine.tone}
          >
            <span className={`h-2 w-2 shrink-0 rounded-pill ${props.engine.tone === "busy" ? "animate-pulse bg-fa" : "bg-warn"}`} />
            <span className="truncate">{props.engine.label}</span>
          </button>
        ) : (
          <span role="status" className="sr-only" data-testid="engine-status" data-tone="ok">{props.engine.label}</span>
        )}
        <NavItem icon={<NavGlyph name="Settings2" />} label="Settings" active={props.view === "settings"} onClick={props.onOpenSettings} />
      </div>

      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.target)} onClose={() => setMenu(null)} />}
      {iconFor && (
        <IconPicker
          title={iconFor.chat ? "Chat icon" : "Project icon"}
          current={iconFor.chat?.icon ?? iconFor.project?.icon ?? null}
          onClose={() => setIconFor(null)}
          onPick={(icon) => (iconFor.chat ? props.onSetChatIcon(iconFor.chat, icon) : iconFor.project && props.onSetProjectIcon(iconFor.project, icon))}
        />
      )}
    </aside>
  );
}
