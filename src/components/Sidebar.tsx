import { useMemo, useState } from "react";
import {
  Briefcase,
  ChevronRight,
  Folder as FolderIcon,
  FolderInput,
  FolderPlus,
  Library,
  MessageSquare,
  Download,
  MoreHorizontal,
  Pencil,
  PanelLeftClose,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings as SettingsIcon,
  Settings2,
  Smile,
  Trash2,
  X,
  Sparkles,
} from "./icons";
import type { Chat, Folder, Project } from "../lib/types";
import { ContextMenu, type CtxItem } from "./ContextMenu";
import { IconPicker } from "./IconPicker";
import type { NavProps } from "./TopBar";
import { Mascot } from "./Mascot";

type MenuTarget = { kind: "chat"; chat: Chat } | { kind: "folder"; folder: Folder } | { kind: "project"; project: Project } | { kind: "bg" };

const rowCls = (active: boolean) =>
  `group relative flex h-8 cursor-pointer select-none items-center gap-2 rounded-item pl-3 pr-1 text-[13.5px] transition-colors duration-100 ${
    active ? "bg-active font-medium text-tx" : "text-tx/90 hover:bg-hover"
  }`;

const inputRowCls = "h-8 w-full rounded-item border border-ac bg-el px-3 text-[13.5px] outline-none shadow-ring";

function NavItem({
  icon,
  label,
  active,
  onClick,
  trailing,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onClick: () => void;
  trailing?: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`group flex h-9 w-full items-center gap-3 rounded-item px-3 text-[14px] transition-colors duration-100 ${
        active ? "bg-active font-semibold text-tx" : "text-tx hover:bg-hover"
      }`}
    >
      <span className="flex h-[18px] w-[18px] items-center justify-center text-ac transition-transform duration-200 group-active:scale-90">{icon}</span>
      <span className="flex-1 truncate text-left">{label}</span>
      {trailing}
    </button>
  );
}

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
  const groups = useMemo(() => {
    const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const today = startOfDay(new Date());
    const DAY = 86400000;
    const out: { label: string; items: Chat[] }[] = [];
    const add = (label: string, c: Chat) => {
      let g = out.find((x) => x.label === label);
      if (!g) out.push((g = { label, items: [] }));
      g.items.push(c);
    };
    for (const c of loose) {
      const raw = (c as unknown as { updated_at?: number | string }).updated_at;
      const t = raw == null ? today : typeof raw === "number" ? (raw < 1e12 ? raw * 1000 : raw) : new Date(raw).getTime();
      const age = today - startOfDay(new Date(t));
      add(age <= 0 ? "Today" : age <= DAY ? "Yesterday" : age <= 7 * DAY ? "Last 7 days" : "Older", c);
    }
    return out;
  }, [loose]);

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
        { label: "Open project chats", icon: <Briefcase size={14} />, onClick: () => props.onSelectProject(p) },
        { label: "Edit project…", icon: <Pencil size={14} />, onClick: () => props.onEditProject(p) },
        { label: "Change icon…", icon: <Smile size={14} />, onClick: () => setIconFor({ project: p }) },
      ];
    }
    return [
      { label: "New conversation", icon: <Plus size={14} />, onClick: props.onNewChat },
      { label: "New project", icon: <Briefcase size={14} />, onClick: props.onNewProject },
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
      className={`press flex h-6 w-6 shrink-0 items-center justify-center rounded-pill text-mu hover:bg-active hover:text-tx ${show ? "" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}`}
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

  return (
    <aside className="flex h-full w-full select-none flex-col bg-side text-tx" onContextMenu={(e) => openMenu(e, { kind: "bg" })}>
      <div className="flex h-14 shrink-0 items-center gap-2.5 px-6">
        <img src="/app-icons/mascot-clear.png" alt="" className="h-[22px] w-[22px] [image-rendering:pixelated]" draggable={false} />
        <span className="text-[15px] font-bold tracking-[-0.01em]">Prometheus</span>
      </div>

      <div className="space-y-0.5 px-3">
        <button
          onClick={props.onNewChat}
          className="press group mb-2.5 flex h-10 w-full items-center justify-center gap-2 rounded-pill bg-ac px-4 text-[14px] font-semibold text-act shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(0_0_0/0.08)] hover:bg-ac2"
        >
          <Plus size={17} className="shrink-0 transition-transform duration-200 group-hover:rotate-90" />
          <span className="truncate">{activeProject ? `New chat in ${activeProject.name}` : "New chat"}</span>
        </button>
        <NavItem icon={<Search size={17} />} label="Search" onClick={props.onOpenSearch} trailing={<kbd>Ctrl K</kbd>} />
        <NavItem icon={<MessageSquare size={17} />} label="Chats" active={props.view === "chat" && !props.activeProjectId} onClick={props.onShowChats} />
        <NavItem icon={<Library size={17} />} label="Knowledge" active={props.view === "notes" || props.view === "knowledge"} onClick={props.onOpenKnowledge} />
        <NavItem icon={<Sparkles size={17} />} label="Creations" active={props.view === "creations"} onClick={props.onOpenCreations} />
        <NavItem icon={<Briefcase size={17} />} label="Projects" active={props.view === "projects" || props.view === "project" || (props.view === "chat" && !!props.activeProjectId)} onClick={props.onOpenProjects} />
      </div>

      <div className="mt-2 flex-1 space-y-0.5 overflow-y-auto px-3 pb-3 [scrollbar-gutter:stable]">
        {activeProject && (
          <div className="mb-1 flex h-9 animate-fade-in items-center gap-2 rounded-item bg-acs pl-3 pr-1 text-[13px] text-ac" data-testid="project-scope">
            {activeProject.icon ? <span className="flex w-4 justify-center text-[14px] leading-none">{activeProject.icon}</span> : <Briefcase size={15} className="shrink-0" />}
            <span className="min-w-0 flex-1 truncate font-semibold">{activeProject.name}</span>
            <button
              onClick={() => props.onSelectProject(null)}
              aria-label="Show all chats"
              title="Show all chats"
              className="press flex h-7 w-7 shrink-0 items-center justify-center rounded-pill text-ac hover:bg-ac/15"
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
            className={inputRowCls}
          />
        )}
        {pinned.length > 0 && <div className="space-y-0.5 pb-1">{pinned.map(chatRow)}</div>}
        {props.folders.map(folderBlock)}
        {groups.map((g) => (
          <div key={g.label}>
            <div className="px-3 pb-1.5 pt-4 text-[11px] font-semibold uppercase tracking-[0.07em] text-fa">{g.label}</div>
            <div className="space-y-0.5">{g.items.map(chatRow)}</div>
          </div>
        ))}
        {scoped.length === 0 && (
          <div className="px-3 py-8 text-center text-[12.5px] leading-relaxed text-fa">
            {activeProject ? "No chats in this project yet." : "No chats yet."}
            <br />
            Right-click here for more options.
          </div>
        )}
      </div>

      <div className="space-y-0.5 border-t border-line px-3 pb-3 pt-2.5">
        {props.updateVersion && (
          <button
            onClick={props.onUpdate}
            className="press group mb-1.5 flex h-11 w-full animate-rise-in items-center gap-2.5 rounded-ctl bg-acs pl-2 pr-3 text-left text-[13px] font-semibold text-ac hover:bg-ac hover:text-act"
          >
            <Mascot state="celebrate" size={28} />
            <span className="min-w-0 flex-1 truncate">Update ready: v{props.updateVersion}</span>
            <Download size={15} className="shrink-0 transition-transform duration-200 group-hover:translate-y-0.5" />
          </button>
        )}
        <button
          type="button"
          onClick={props.onOpenEngines}
          title="Engines on this PC"
          className="flex h-7 w-full items-center gap-2.5 rounded-item px-3 text-left text-[12px] text-mu hover:bg-hover hover:text-tx"
          data-testid="engine-status"
          data-tone={props.engine.tone}
        >
          <span className="relative flex h-2 w-2 items-center justify-center">
            {props.engine.tone === "ok" && <span className="absolute h-2 w-2 animate-ping rounded-pill bg-ok opacity-40 [animation-duration:2.4s] [animation-iteration-count:2]" />}
            <span className={`relative h-2 w-2 rounded-pill ${props.engine.tone === "ok" ? "bg-ok" : props.engine.tone === "busy" ? "animate-pulse bg-fa" : "bg-line2"}`} />
          </span>
          <span className="truncate">{props.engine.label}</span>
        </button>
        <NavItem icon={<Settings2 size={17} />} label="Settings" active={props.view === "settings"} onClick={props.onOpenSettings} />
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
