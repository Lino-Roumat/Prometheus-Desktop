import { useMemo, useState, type RefObject } from "react";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderPlus,
  MessageSquare,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings as SettingsIcon,
  Trash2,
} from "lucide-react";
import type { Chat, Project } from "../lib/types";

function ChatRow({
  chat,
  active,
  onSelect,
  onRename,
  onDelete,
  onTogglePin,
}: {
  chat: Chat;
  active: boolean;
  onSelect: () => void;
  onRename: (title: string) => void;
  onDelete: () => void;
  onTogglePin: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(chat.title);

  if (editing) {
    return (
      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => {
          setEditing(false);
          if (title.trim() && title !== chat.title) onRename(title.trim());
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setTitle(chat.title);
            setEditing(false);
          }
        }}
        className="w-full rounded-md bg-zinc-200 px-2 py-1.5 text-sm outline-none dark:bg-zinc-700"
      />
    );
  }

  return (
    <div
      className={`group relative flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
        active ? "bg-zinc-200 dark:bg-zinc-700/70" : "hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
      }`}
      onClick={onSelect}
      onMouseLeave={() => setMenu(false)}
    >
      {chat.pinned ? <Pin size={13} className="shrink-0 text-ember-400" /> : null}
      <span className="flex-1 truncate">{chat.title}</span>
      <button
        className="opacity-0 group-hover:opacity-100"
        onClick={(e) => {
          e.stopPropagation();
          setMenu((m) => !m);
        }}
      >
        <MoreHorizontal size={15} />
      </button>
      {menu && (
        <div
          className="absolute right-0 top-8 z-20 w-40 rounded-lg border border-zinc-200 bg-white p-1 text-sm shadow-lg dark:border-zinc-700 dark:bg-zinc-800"
          onClick={(e) => e.stopPropagation()}
        >
          <MenuItem icon={<Pencil size={14} />} label="Rename" onClick={() => { setMenu(false); setEditing(true); }} />
          <MenuItem
            icon={chat.pinned ? <PinOff size={14} /> : <Pin size={14} />}
            label={chat.pinned ? "Unpin" : "Pin"}
            onClick={() => { setMenu(false); onTogglePin(); }}
          />
          <MenuItem
            icon={<Trash2 size={14} />}
            label="Delete"
            danger
            onClick={() => { setMenu(false); onDelete(); }}
          />
        </div>
      )}
    </div>
  );
}

function MenuItem({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-700 ${
        danger ? "text-red-500" : ""
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function groupByDate(chats: Chat[]) {
  const day = 86_400_000;
  const startOfToday = new Date().setHours(0, 0, 0, 0);
  const groups: [string, Chat[]][] = [
    ["Pinned", []],
    ["Today", []],
    ["Yesterday", []],
    ["Previous 7 days", []],
    ["Previous 30 days", []],
    ["Older", []],
  ];
  for (const c of chats) {
    if (c.pinned) groups[0][1].push(c);
    else if (c.updated_at >= startOfToday) groups[1][1].push(c);
    else if (c.updated_at >= startOfToday - day) groups[2][1].push(c);
    else if (c.updated_at >= startOfToday - 7 * day) groups[3][1].push(c);
    else if (c.updated_at >= startOfToday - 30 * day) groups[4][1].push(c);
    else groups[5][1].push(c);
  }
  return groups.filter(([, list]) => list.length);
}

export function Sidebar(props: {
  chats: Chat[];
  projects: Project[];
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
  onOpenSettings: () => void;
  version: string;
  updateDot: boolean;
  view: "chat" | "notes";
  onOpenNotes: () => void;
  notesCount: number;
  searchRef: RefObject<HTMLInputElement | null>;
}) {
  const [q, setQ] = useState("");
  const [projectsOpen, setProjectsOpen] = useState(true);

  const visibleChats = useMemo(() => {
    let list = props.chats;
    if (props.searchHits) list = list.filter((c) => props.searchHits!.has(c.id));
    if (props.activeProjectId) list = list.filter((c) => c.project_id === props.activeProjectId);
    return list;
  }, [props.chats, props.searchHits, props.activeProjectId]);

  const activeProject = props.projects.find((p) => p.id === props.activeProjectId) ?? null;

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex items-center gap-2 px-4 pb-2 pt-4">
        <img src="/logo.svg" alt="" className="h-7 w-7" />
        <span className="text-lg font-semibold tracking-tight">Prometheus</span>
      </div>

      <div className="px-3">
        <button
          onClick={props.onNewChat}
          className="flex w-full items-center gap-2 rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-200/70 dark:border-zinc-700 dark:hover:bg-zinc-800"
        >
          <Plus size={16} /> New chat{activeProject ? ` in ${activeProject.name}` : ""}
          <span className="ml-auto text-xs font-normal text-zinc-500">Ctrl+N</span>
        </button>
        <div className="mt-2 flex items-center gap-2 rounded-lg bg-zinc-200/60 px-2.5 py-1.5 dark:bg-zinc-800/70">
          <Search size={14} className="text-zinc-500" />
          <input
            ref={props.searchRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              props.onSearch(e.target.value);
            }}
            placeholder="Search chats (Ctrl+K)"
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-zinc-500"
          />
        </div>
      </div>

      <div className="mt-2 px-3">
        <button
          onClick={props.onOpenNotes}
          className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
            props.view === "notes" ? "bg-zinc-200 dark:bg-zinc-700/70" : "hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
          }`}
        >
          <NotebookPen size={15} className="text-zinc-500" />
          <span className="flex-1 text-left">Notes</span>
          {props.notesCount > 0 && <span className="text-xs text-zinc-500">{props.notesCount}</span>}
        </button>
      </div>

      <div className="mt-3 flex-1 overflow-y-auto px-3 pb-3">
        <div className="mb-1 flex items-center justify-between px-1 text-xs font-medium uppercase tracking-wide text-zinc-500">
          <button className="flex items-center gap-1" onClick={() => setProjectsOpen((o) => !o)}>
            {projectsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />} Projects
          </button>
          <button title="New project" onClick={props.onNewProject} className="hover:text-zinc-200">
            <FolderPlus size={15} />
          </button>
        </div>
        {projectsOpen && (
          <div className="mb-3 space-y-0.5">
            <ProjectRow label="All chats" icon={<MessageSquare size={15} />} active={props.view === "chat" && !props.activeProjectId} onClick={() => props.onSelectProject(null)} />
            {props.projects.map((p) => (
              <ProjectRow
                key={p.id}
                label={p.name}
                icon={<Folder size={15} />}
                active={props.view === "chat" && props.activeProjectId === p.id}
                onClick={() => props.onSelectProject(p)}
                onEdit={() => props.onEditProject(p)}
              />
            ))}
            {props.projects.length === 0 && (
              <button onClick={props.onNewProject} className="w-full px-2 py-1 text-left text-xs text-zinc-500 hover:text-zinc-300">
                Create a project to group chats and give them shared instructions.
              </button>
            )}
          </div>
        )}

        {groupByDate(visibleChats).map(([label, list]) => (
          <div key={label} className="mb-3">
            <div className="mb-1 px-1 text-xs font-medium text-zinc-500">{label}</div>
            <div className="space-y-0.5">
              {list.map((c) => (
                <ChatRow
                  key={c.id}
                  chat={c}
                  active={props.view === "chat" && c.id === props.activeChatId}
                  onSelect={() => props.onSelectChat(c)}
                  onRename={(t) => props.onRenameChat(c, t)}
                  onDelete={() => props.onDeleteChat(c)}
                  onTogglePin={() => props.onTogglePin(c)}
                />
              ))}
            </div>
          </div>
        ))}
        {visibleChats.length === 0 && (
          <div className="px-1 py-6 text-center text-sm text-zinc-500">{q ? "No chats match." : "No chats yet."}</div>
        )}
      </div>

      <button
        onClick={props.onOpenSettings}
        className="flex items-center gap-2 border-t border-zinc-200 px-4 py-3 text-sm hover:bg-zinc-200/60 dark:border-zinc-800 dark:hover:bg-zinc-900"
      >
        <SettingsIcon size={16} />
        Settings
        {props.updateDot && <span className="h-2 w-2 rounded-full bg-ember-400" />}
        <span className="ml-auto text-xs text-zinc-500">v{props.version}</span>
      </button>
    </aside>
  );
}

function ProjectRow({ label, icon, active, onClick, onEdit }: { label: string; icon: React.ReactNode; active: boolean; onClick: () => void; onEdit?: () => void }) {
  return (
    <div
      onClick={onClick}
      className={`group flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
        active ? "bg-zinc-200 dark:bg-zinc-700/70" : "hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
      }`}
    >
      <span className="text-zinc-500">{icon}</span>
      <span className="flex-1 truncate">{label}</span>
      {onEdit && (
        <button
          className="opacity-0 group-hover:opacity-100"
          title="Edit project"
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
        >
          <Pencil size={13} />
        </button>
      )}
    </div>
  );
}
