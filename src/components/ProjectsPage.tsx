import { Folder, MoreHorizontal, Plus } from "./icons";
import type { Chat, Project } from "../lib/types";
import { IconTile, PageHeader, pillPrimary, pillPrimaryStyle } from "./PageHeader";

/** Projects home: one card per project with how many chats it holds. */
export function ProjectsPage({
  projects,
  chats,
  onOpen,
  onEdit,
  onNew,
}: {
  projects: Project[];
  chats: Chat[];
  onOpen: (p: Project) => void;
  onEdit: (p: Project) => void;
  onNew: () => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="Projects">
        <button className={pillPrimary} style={pillPrimaryStyle} onClick={onNew}>
          <Plus size={14} /> New project
        </button>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-8 pt-2">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
          {projects.map((p) => {
            const n = chats.filter((c) => c.project_id === p.id).length;
            return (
              <div
                key={p.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpen(p)}
                onKeyDown={(e) => e.key === "Enter" && onOpen(p)}
                className="group relative flex cursor-pointer flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-4 transition hover:border-zinc-300 hover:shadow-sm"
              >
                <button
                  title="Edit project"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit(p);
                  }}
                  className="absolute right-3 top-3 rounded-full p-1 text-zinc-500 opacity-0 hover:bg-zinc-200 group-hover:opacity-100"
                >
                  <MoreHorizontal size={16} />
                </button>
                <IconTile>{p.icon ? <span className="text-[20px] leading-none">{p.icon}</span> : <Folder size={18} />}</IconTile>
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-semibold">{p.name}</div>
                  <div className="text-xs text-zinc-500">
                    {n} {n === 1 ? "chat" : "chats"}
                  </div>
                </div>
              </div>
            );
          })}
          <button
            onClick={onNew}
            className="flex min-h-[130px] items-center justify-center gap-2 rounded-2xl border border-dashed border-zinc-300 text-sm text-zinc-500 transition hover:border-zinc-400 hover:text-zinc-700"
          >
            <Plus size={16} /> New project
          </button>
        </div>
      </div>
    </div>
  );
}
