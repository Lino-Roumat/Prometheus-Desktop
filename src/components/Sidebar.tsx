import { useEffect, useMemo, useState, type RefObject } from "react";
import {
  Briefcase,
  ChevronDown,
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
} from "./icons";
import type { Chat, Folder, Project } from "../lib/types";
import { ContextMenu, type CtxItem } from "./ContextMenu";
import { IconPicker } from "./IconPicker";
import type { NavProps } from "./TopBar";
import { Mascot } from "./Mascot";

type MenuTarget = { kind: "chat"; chat: Chat } | { kind: "folder"; folder: Folder } | { kind: "project"; project: Project } | { kind: "bg" };

const rowCls = (active: boolean) =>
  `group relative flex cursor-pointer items-center gap-2 rounded-xl px-3 py-1.5 text-[13.5px] transition-colors duration-100 ${
    active ? "bg-zinc-200 dark:bg-zinc-800" : "hover:bg-zinc-200/60 dark:hover:bg-zinc-900"
  }`;

const inputRowCls = "w-full rounded-xl bg-zinc-200 px-2 py-1.5 text-sm outline-none dark:bg-zinc-700";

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
      className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-colors duration-100 ${
        active ? "bg-zinc-200 font-medium dark:bg-zinc-800" : "hover:bg-zinc-200/60 dark:hover:bg-zinc-900"
      }`}
    >
      <span className="text-ember-500">{icon}</span>
      <span className="flex-1 text-left">{label}</span>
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
  searchHits: Set<string> | null;
  onSearch: (q: string) => void;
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
  view: "chat" | "notes";
  onOpenKnowledge: () => void;
  searchRef: RefObject<HTMLInputElement | null>;
  searchSignal: number;
  nav: NavProps;
  ollamaOk: boolean | null;
  updateVersion: string | null;
  onUpdate: () => void;
  onShowChats: () => void;
}) {
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [newFolder, setNewFolder] = useState<{ chatId: string | null; name: string } | null>(null);
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [renamingChat, setRenamingChat] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [menu, setMenu] = useState<{ x: number; y: number; target: MenuTarget } | null>(null);
  const [iconFor, setIconFor] = useState<{ chat?: Chat; project?: Project } | null>(null);

  useEffect(() => {
    if (props.searchSignal > 0) {
      setSearching(true);
      setTimeout(() => props.searchRef.current?.select(), 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.searchSignal]);

  const activeProject = props.projects.find((p) => p.id === props.activeProjectId) ?? null;

  const scoped = useMemo(() => {
    let list = props.chats;
    if (props.searchHits) list = list.filter((c) => props.searchHits!.has(c.id));
    if (props.activeProjectId) list = list.filter((c) => c.project_id === props.activeProjectId);
    return list;
  }, [props.chats, props.searchHits, props.activeProjectId]);

  const pinned = scoped.filter((c) => c.pinned);
  const folderIds = new Set(props.folders.map((f) => f.id));
  const loose = scoped.filter((c) => !c.pinned && (!c.folder_id || !folderIds.has(c.folder_id)));
  const results = q.trim() ? scoped : null;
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
      { label: "Search", icon: <Search size={14} />, onClick: () => { setSearching(true); } },
      "divider",
      { label: "Hide sidebar", icon: <PanelLeftClose size={14} />, onClick: props.onHideSidebar },
      { label: "Options", icon: <SettingsIcon size={14} />, onClick: props.onOpenSettings },
    ];
  };

  const moreBtn = (target: MenuTarget, show = false) => (
    <button
      title="More"
      className={show ? "" : "opacity-0 group-hover:opacity-100"}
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
        {c.icon ? <span className="w-4 shrink-0 text-center text-[15px] leading-none">{c.icon}</span> : c.pinned ? <Pin size={12} className="shrink-0 text-zinc-500" /> : null}
        <span className="flex-1 truncate">{c.title}</span>
        {moreBtn({ kind: "chat", chat: c })}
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
            {open ? <ChevronDown size={14} className="text-zinc-500" /> : <ChevronRight size={14} className="text-zinc-500" />}
            <FolderIcon size={15} className="text-zinc-500" />
            <span className="flex-1 truncate">{f.name}</span>
            <span className="text-xs text-zinc-500 group-hover:hidden">{inFolder.length || ""}</span>
            <span className="hidden group-hover:block">{moreBtn({ kind: "folder", folder: f }, true)}</span>
          </div>
        )}
        {open && inFolder.length > 0 && <div className="ml-4 space-y-0.5 border-l border-zinc-200 pl-2 dark:border-zinc-800">{inFolder.map(chatRow)}</div>}
      </div>
    );
  };

  return (
    <aside
      className="flex h-full w-full flex-col bg-zinc-50 dark:bg-zinc-950"
      onContextMenu={(e) => openMenu(e, { kind: "bg" })}
    >
      <div className="flex shrink-0 items-center gap-2 px-5 pb-3 pt-4">
        <img src="/logo.svg" alt="" className="h-5 w-5" draggable={false} />
        <span className="text-[15px] font-semibold">Prometheus</span>
      </div>

      <div className="space-y-0.5 px-3">
        <button
          onClick={props.onNewChat}
          className="mb-2 flex w-full items-center justify-center gap-2 rounded-full bg-ember-500 px-4 py-2.5 text-sm font-semibold transition hover:bg-ember-600 active:scale-[0.98]"
          style={{ color: "var(--pm-act, #fff)" }}
        >
          <Plus size={16} /> {`New chat${activeProject ? ` in ${activeProject.name}` : ""}`}
        </button>
        {searching ? (
          <div className="flex items-center gap-2 rounded-full bg-zinc-200/70 px-3 py-2 dark:bg-zinc-800">
            <Search size={15} className="text-zinc-500" />
            <input
              ref={props.searchRef}
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                props.onSearch(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setQ("");
                  props.onSearch("");
                  setSearching(false);
                }
              }}
              placeholder="Search chats"
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-zinc-500"
            />
            <button
              onClick={() => {
                setQ("");
                props.onSearch("");
                setSearching(false);
              }}
            >
              <X size={14} className="text-zinc-500" />
            </button>
          </div>
        ) : (
          <NavItem
            icon={<Search size={16} />}
            label="Search"
            onClick={() => setSearching(true)}
            trailing={<kbd className="rounded-md border border-zinc-300 px-1.5 text-[10.5px] text-zinc-500 dark:border-zinc-700" style={{ fontFamily: "var(--font-mono)" }}>Ctrl K</kbd>}
          />
        )}
        <NavItem icon={<MessageSquare size={16} />} label="Chats" active={props.view === "chat" && !props.activeProjectId} onClick={props.onShowChats} />
        <NavItem icon={<Library size={16} />} label="Knowledge" active={props.view === "notes"} onClick={props.onOpenKnowledge} />
        <NavItem
          icon={<Briefcase size={16} />}
          label="Projects"
          active={props.view === "chat" && !!props.activeProjectId}
          onClick={() => setProjectsOpen((o) => !o)}
          trailing={projectsOpen ? <ChevronDown size={14} className="text-zinc-500" /> : <ChevronRight size={14} className="text-zinc-500" />}
        />
        {projectsOpen && (
          <div className="mb-1 ml-3 space-y-0.5 border-l border-zinc-200 pl-2 dark:border-zinc-800">
            {props.activeProjectId && (
              <button onClick={() => props.onSelectProject(null)} className="w-full rounded-md px-2 py-1 text-left text-xs text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-800">
                Show all chats
              </button>
            )}
            {props.projects.map((p) => (
              <div
                key={p.id}
                onClick={() => props.onSelectProject(p)}
                onContextMenu={(e) => openMenu(e, { kind: "project", project: p })}
                className={rowCls(props.activeProjectId === p.id)}
              >
                {p.icon && <span className="w-4 shrink-0 text-center text-[15px] leading-none">{p.icon}</span>}
                <span className="flex-1 truncate">{p.name}</span>
                {moreBtn({ kind: "project", project: p })}
              </div>
            ))}
            <button onClick={props.onNewProject} className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-300 dark:hover:bg-zinc-800">
              <Plus size={13} /> New project
            </button>
          </div>
        )}
      </div>

      <div className="mt-3 flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
        {activeProject && (
          <div className="mb-2 flex items-center gap-2 rounded-lg bg-ember-500/10 px-2.5 py-1.5 text-xs text-ember-400">
            <Briefcase size={13} /> <span className="flex-1 truncate">Showing chats in {activeProject.name}</span>
            <button onClick={() => props.onSelectProject(null)}>
              <X size={13} />
            </button>
          </div>
        )}

        {results ? (
          <>
            <div className="px-2 pb-1 text-xs font-medium text-zinc-500">Results ({results.length})</div>
            {results.map(chatRow)}
            {results.length === 0 && <div className="px-2 py-4 text-center text-sm text-zinc-500">No chats match.</div>}
          </>
        ) : (
          <>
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
            {pinned.map(chatRow)}
            {props.folders.map(folderBlock)}
            {groups.map((g) => (
              <div key={g.label}>
                <div className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{g.label}</div>
                <div className="space-y-0.5">{g.items.map(chatRow)}</div>
              </div>
            ))}
            {props.chats.length === 0 && <div className="px-2 py-6 text-center text-xs text-zinc-500">No chats yet. Right-click here for options.</div>}
          </>
        )}
      </div>

      <div className="space-y-1 border-t border-zinc-200 px-3 pb-2 pt-3 dark:border-zinc-800">
        {props.updateVersion && (
          <button
            onClick={props.onUpdate}
            className="flex w-full items-center gap-2 rounded-xl bg-ember-500/15 px-2.5 py-1.5 text-left text-[13px] font-semibold text-ember-500 transition hover:bg-ember-500/25"
          >
            <Mascot state="celebrate" size={26} />
            <span className="flex-1 truncate">Update ready: v{props.updateVersion}</span>
            <Download size={14} />
          </button>
        )}
        <div className="flex items-center gap-2 px-2.5 py-1 text-xs text-zinc-500">
          <span className={`h-2 w-2 rounded-full ${props.ollamaOk === false ? "bg-red-500" : props.ollamaOk ? "bg-emerald-500" : "bg-zinc-400"}`} />
          {props.ollamaOk === false ? "Ollama not running" : props.ollamaOk ? "Ollama connected" : "Checking Ollama…"}
        </div>
        <button
          onClick={props.onOpenSettings}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm hover:bg-zinc-200/60 dark:hover:bg-zinc-900"
        >
          <Settings2 size={16} className="text-ember-500" />
          Settings
          <span className="ml-auto text-xs text-zinc-500">v{props.version}</span>
        </button>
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
