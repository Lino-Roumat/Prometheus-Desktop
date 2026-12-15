import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  Briefcase,
  ChevronDown,
  ChevronRight,
  Folder as FolderIcon,
  FolderInput,
  FolderPlus,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings as SettingsIcon,
  Trash2,
  X,
} from "lucide-react";
import type { Chat, Folder, Project } from "../lib/types";
import { Divider, MenuItem, MenuLabel, Popover } from "./ui";

function ChatRow({
  chat,
  active,
  folders,
  onSelect,
  onRename,
  onDelete,
  onTogglePin,
  onMove,
}: {
  chat: Chat;
  active: boolean;
  folders: Folder[];
  onSelect: () => void;
  onRename: (title: string) => void;
  onDelete: () => void;
  onTogglePin: () => void;
  onMove: (folderId: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(chat.title);
  const [movePicker, setMovePicker] = useState(false);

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
    >
      <span className="flex-1 truncate">{chat.title}</span>
      <Popover
        align="right"
        className="w-52"
        trigger={(toggle, open) => (
          <button
            className={`${open ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
            onClick={(e) => {
              e.stopPropagation();
              setMovePicker(false);
              toggle();
            }}
          >
            <MoreHorizontal size={15} />
          </button>
        )}
      >
        {(close) =>
          movePicker ? (
            <div className="max-h-64 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              <MenuLabel>Move to folder</MenuLabel>
              <MenuItem label="No folder (Unsorted)" checked={!chat.folder_id} onClick={() => { close(); onMove(null); }} />
              {folders.map((f) => (
                <MenuItem
                  key={f.id}
                  icon={<FolderIcon size={14} />}
                  label={<span className="block max-w-[150px] truncate">{f.name}</span>}
                  checked={chat.folder_id === f.id}
                  onClick={() => { close(); onMove(f.id); }}
                />
              ))}
              {folders.length === 0 && <div className="px-2.5 py-2 text-xs text-zinc-500">Create a folder first with the folder button in the sidebar.</div>}
            </div>
          ) : (
            <div onClick={(e) => e.stopPropagation()}>
              <MenuItem icon={<Pencil size={14} />} label="Rename" onClick={() => { close(); setEditing(true); }} />
              <MenuItem
                icon={chat.pinned ? <PinOff size={14} /> : <Pin size={14} />}
                label={chat.pinned ? "Unpin" : "Pin"}
                onClick={() => { close(); onTogglePin(); }}
              />
              <MenuItem icon={<FolderInput size={14} />} label="Move to folder…" onClick={() => setMovePicker(true)} />
              <Divider />
              <MenuItem icon={<Trash2 size={14} />} label="Delete" danger onClick={() => { close(); onDelete(); }} />
            </div>
          )
        }
      </Popover>
    </div>
  );
}

function Section({ label, children, action }: { label: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-3">
      <div className="mb-1 flex items-center justify-between px-2 text-xs font-medium text-zinc-500">
        <span>{label}</span>
        {action}
      </div>
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

function NavItem({
  icon,
  label,
  hint,
  active,
  onClick,
  trailing,
}: {
  icon: React.ReactNode;
  label: string;
  hint?: string;
  active?: boolean;
  onClick: () => void;
  trailing?: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm ${
        active ? "bg-zinc-200 dark:bg-zinc-800" : "hover:bg-zinc-200/60 dark:hover:bg-zinc-800/70"
      }`}
    >
      <span className="text-zinc-500 dark:text-zinc-400">{icon}</span>
      <span className="flex-1 text-left">{label}</span>
      {hint && <span className="text-xs text-zinc-500">{hint}</span>}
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
  onCreateFolder: (name: string) => void;
  onRenameFolder: (f: Folder, name: string) => void;
  onDeleteFolder: (f: Folder) => void;
  onToggleFolder: (f: Folder) => void;
  onOpenSettings: () => void;
  version: string;
  updateDot: boolean;
  view: "chat" | "notes";
  onOpenNotes: () => void;
  notesCount: number;
  searchRef: RefObject<HTMLInputElement | null>;
  searchSignal: number;
}) {
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [folderName, setFolderName] = useState("");
  useEffect(() => {
    if (props.searchSignal > 0) {
      setSearching(true);
      setTimeout(() => props.searchRef.current?.select(), 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.searchSignal]);
  const wasSearching = useRef(false);
  wasSearching.current = searching;

  const activeProject = props.projects.find((p) => p.id === props.activeProjectId) ?? null;

  const scoped = useMemo(() => {
    let list = props.chats;
    if (props.searchHits) list = list.filter((c) => props.searchHits!.has(c.id));
    if (props.activeProjectId) list = list.filter((c) => c.project_id === props.activeProjectId);
    return list;
  }, [props.chats, props.searchHits, props.activeProjectId]);

  const pinned = scoped.filter((c) => c.pinned);
  const folderIds = new Set(props.folders.map((f) => f.id));
  const unsorted = scoped.filter((c) => !c.pinned && (!c.folder_id || !folderIds.has(c.folder_id)));
  const results = q.trim() ? scoped : null;

  const row = (c: Chat) => (
    <ChatRow
      key={c.id}
      chat={c}
      active={props.view === "chat" && c.id === props.activeChatId}
      folders={props.folders}
      onSelect={() => props.onSelectChat(c)}
      onRename={(t) => props.onRenameChat(c, t)}
      onDelete={() => props.onDeleteChat(c)}
      onTogglePin={() => props.onTogglePin(c)}
      onMove={(id) => props.onMoveChat(c, id)}
    />
  );

  const submitFolder = () => {
    const n = (newFolder ?? "").trim();
    if (n) props.onCreateFolder(n);
    setNewFolder(null);
  };

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950">
      <div data-tauri-drag-region className="flex h-11 shrink-0 items-center gap-2 px-4">
        <img src="/logo.svg" alt="" className="pointer-events-none h-6 w-6 rounded-md" />
        <span className="pointer-events-none text-[15px] font-semibold tracking-tight">Prometheus</span>
      </div>

      <div className="space-y-0.5 px-3">
        <NavItem icon={<Plus size={16} />} label={`New chat${activeProject ? ` in ${activeProject.name}` : ""}`} hint="Ctrl+N" onClick={props.onNewChat} />
        {searching ? (
          <div className="flex items-center gap-2 rounded-lg bg-zinc-200/70 px-2.5 py-1.5 dark:bg-zinc-800">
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
          <NavItem icon={<Search size={16} />} label="Search" hint="Ctrl+K" onClick={() => setSearching(true)} />
        )}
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
                className={`group flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
                  props.activeProjectId === p.id ? "bg-zinc-200 dark:bg-zinc-700/70" : "hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
                }`}
              >
                <span className="flex-1 truncate">{p.name}</span>
                <button
                  className="opacity-0 group-hover:opacity-100"
                  title="Edit project"
                  onClick={(e) => {
                    e.stopPropagation();
                    props.onEditProject(p);
                  }}
                >
                  <Pencil size={13} />
                </button>
              </div>
            ))}
            <button onClick={props.onNewProject} className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-300 dark:hover:bg-zinc-800">
              <Plus size={13} /> New project
            </button>
          </div>
        )}
        <NavItem
          icon={<NotebookPen size={16} />}
          label="Notes"
          active={props.view === "notes"}
          onClick={props.onOpenNotes}
          trailing={props.notesCount > 0 ? <span className="text-xs text-zinc-500">{props.notesCount}</span> : undefined}
        />
      </div>

      <div className="mt-3 flex-1 overflow-y-auto px-3 pb-3">
        {activeProject && (
          <div className="mb-3 flex items-center gap-2 rounded-lg bg-ember-500/10 px-2.5 py-1.5 text-xs text-ember-400">
            <Briefcase size={13} /> <span className="flex-1 truncate">Showing chats in {activeProject.name}</span>
            <button onClick={() => props.onSelectProject(null)}>
              <X size={13} />
            </button>
          </div>
        )}

        {results ? (
          <Section label={`Results (${results.length})`}>
            {results.map(row)}
            {results.length === 0 && <div className="px-2 py-4 text-center text-sm text-zinc-500">No chats match.</div>}
          </Section>
        ) : (
          <>
            {pinned.length > 0 && <Section label="Pinned">{pinned.map(row)}</Section>}

            <Section
              label="Folders"
              action={
                <button title="New folder" onClick={() => setNewFolder("")} className="text-zinc-500 hover:text-zinc-200">
                  <FolderPlus size={15} />
                </button>
              }
            >
              {newFolder !== null && (
                <input
                  autoFocus
                  value={newFolder}
                  onChange={(e) => setNewFolder(e.target.value)}
                  onBlur={submitFolder}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") submitFolder();
                    if (e.key === "Escape") setNewFolder(null);
                  }}
                  placeholder="Folder name"
                  className="w-full rounded-md bg-zinc-200 px-2 py-1.5 text-sm outline-none dark:bg-zinc-700"
                />
              )}
              {props.folders.map((f) => {
                const inFolder = scoped.filter((c) => !c.pinned && c.folder_id === f.id);
                const open = !f.collapsed;
                return (
                  <div key={f.id}>
                    {renamingFolder === f.id ? (
                      <input
                        autoFocus
                        value={folderName}
                        onChange={(e) => setFolderName(e.target.value)}
                        onBlur={() => {
                          if (folderName.trim()) props.onRenameFolder(f, folderName.trim());
                          setRenamingFolder(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                          if (e.key === "Escape") setRenamingFolder(null);
                        }}
                        className="w-full rounded-md bg-zinc-200 px-2 py-1.5 text-sm outline-none dark:bg-zinc-700"
                      />
                    ) : (
                      <div
                        onClick={() => props.onToggleFolder(f)}
                        className="group flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
                      >
                        {open ? <ChevronDown size={14} className="text-zinc-500" /> : <ChevronRight size={14} className="text-zinc-500" />}
                        <FolderIcon size={15} className="text-zinc-500" />
                        <span className="flex-1 truncate">{f.name}</span>
                        <span className="text-xs text-zinc-500 group-hover:hidden">{inFolder.length || ""}</span>
                        <Popover
                          align="right"
                          className="w-44"
                          trigger={(toggle) => (
                            <button
                              className="hidden group-hover:block"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggle();
                              }}
                            >
                              <MoreHorizontal size={15} />
                            </button>
                          )}
                        >
                          {(close) => (
                            <div onClick={(e) => e.stopPropagation()}>
                              <MenuItem
                                icon={<Pencil size={14} />}
                                label="Rename"
                                onClick={() => {
                                  close();
                                  setFolderName(f.name);
                                  setRenamingFolder(f.id);
                                }}
                              />
                              <MenuItem
                                icon={<Trash2 size={14} />}
                                label="Delete folder"
                                danger
                                onClick={() => {
                                  close();
                                  props.onDeleteFolder(f);
                                }}
                              />
                            </div>
                          )}
                        </Popover>
                      </div>
                    )}
                    {open && inFolder.length > 0 && <div className="ml-4 space-y-0.5 border-l border-zinc-200 pl-2 dark:border-zinc-800">{inFolder.map(row)}</div>}
                    {open && inFolder.length === 0 && renamingFolder !== f.id && (
                      <div className="ml-6 py-1 text-xs text-zinc-500">Empty. Use a chat's ⋯ menu to move it here.</div>
                    )}
                  </div>
                );
              })}
              {props.folders.length === 0 && newFolder === null && (
                <button onClick={() => setNewFolder("")} className="w-full px-2 py-1 text-left text-xs text-zinc-500 hover:text-zinc-300">
                  Create a folder to sort your chats.
                </button>
              )}
            </Section>

            <Section label="Unsorted">
              {unsorted.map(row)}
              {unsorted.length === 0 && <div className="px-2 py-2 text-xs text-zinc-500">{props.chats.length ? "Nothing here." : "No chats yet."}</div>}
            </Section>
          </>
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
