import { MoreHorizontal, Plus } from "./icons";
import { ProjectsIcon } from "./comet";
import type { Chat, Project } from "../lib/types";
import { PageHeader, pageBody } from "./PageHeader";
import { Button, EmptyState, IconBtn } from "./ui";
import { LibraryCard, NewCard } from "./KnowledgePage";

/** Projects home: one card per project with how many chats it holds. Same cards as Knowledge. */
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
      <PageHeader title="Projects" desc="Keep related chats together, with their own instructions, files and default model.">
        <Button variant="primary" icon={<Plus size={15} />} onClick={onNew}>
          New project
        </Button>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto pb-10 pt-1">
        <div className={pageBody}>
          {projects.length === 0 ? (
            <EmptyState
              icon={<ProjectsIcon size={22} />}
              title="No projects yet"
              action={
                <Button variant="primary" icon={<Plus size={15} />} onClick={onNew}>
                  New project
                </Button>
              }
            >
              A project keeps related chats together, with its own instructions and documents.
            </EmptyState>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(16.5rem,1fr))] gap-4">
              {projects.map((p) => {
                const n = chats.filter((c) => c.project_id === p.id).length;
                const last = chats.filter((c) => c.project_id === p.id).reduce((m, c) => Math.max(m, c.updated_at), 0);
                return (
                  <LibraryCard
                    key={p.id}
                    icon={p.icon ? <span className="leading-none">{p.icon}</span> : <ProjectsIcon size={18} />}
                    title={p.name}
                    meta={`${n} ${n === 1 ? "chat" : "chats"}`}
                    footer={
                      <span className="truncate text-[12px] text-fa">
                        {p.instructions.trim() ? p.instructions.trim().split("\n")[0] : last ? `Last chat ${new Date(last).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "No instructions yet"}
                      </span>
                    }
                    onClick={() => onOpen(p)}
                    corner={
                      <span className="opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
                        <IconBtn
                          size="sm"
                          label="Edit project"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEdit(p);
                          }}
                        >
                          <MoreHorizontal size={16} />
                        </IconBtn>
                      </span>
                    }
                  />
                );
              })}
              <NewCard label="New project" onClick={onNew} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
