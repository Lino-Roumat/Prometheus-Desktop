import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Folder, X } from "lucide-react";
import { Sidebar } from "./components/Sidebar";
import { MessageView } from "./components/MessageView";
import { Composer } from "./components/Composer";
import { ModelPicker } from "./components/ModelPicker";
import { SettingsDialog } from "./components/SettingsDialog";
import { ProjectDialog } from "./components/ProjectDialog";
import { OllamaHelp } from "./components/OllamaHelp";
import * as db from "./lib/db";
import { ollamaCancel, ollamaChat, ollamaGenerate, ollamaModels, ollamaStatus, type ChatMsg } from "./lib/ollama";
import { appVersion, checkForUpdate, installUpdate, type UpdateState } from "./lib/updater";
import { DEFAULT_SETTINGS, type Chat, type Message, type ModelInfo, type Project, type Settings } from "./lib/types";

interface Draft {
  requestId: string;
  content: string;
  thinking: string;
  model: string;
}

const SUGGESTIONS = [
  "Explain a concept I'm learning, step by step",
  "Help me write a polite email",
  "Brainstorm ideas for a weekend project",
  "Summarize a text I'll paste",
];

export default function App() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [version, setVersion] = useState("");
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [ollamaOk, setOllamaOk] = useState<boolean | null>(null);

  const [projects, setProjects] = useState<Project[]>([]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [pendingModel, setPendingModel] = useState<string>("");
  const [searchHits, setSearchHits] = useState<Set<string> | null>(null);

  const [showSettings, setShowSettings] = useState(false);
  const [projectDialog, setProjectDialog] = useState<{ project: Project | null } | null>(null);
  const [update, setUpdate] = useState<UpdateState>({ kind: "idle" });
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const activeChatRef = useRef<string | null>(null);
  activeChatRef.current = activeChatId;
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  const activeChat = chats.find((c) => c.id === activeChatId) ?? null;
  const activeProject = projects.find((p) => p.id === (activeChat?.project_id ?? activeProjectId)) ?? null;

  // ---------- startup ----------
  const refreshModels = useCallback(async (url: string) => {
    const st = await ollamaStatus(url).catch(() => ({ ok: false }));
    setOllamaOk(st.ok);
    if (st.ok) {
      try {
        setModels(await ollamaModels(url));
      } catch {
        setModels([]);
      }
    } else {
      setModels([]);
    }
  }, []);

  const doCheckUpdate = useCallback(async (silent: boolean) => {
    setUpdate({ kind: "checking" });
    try {
      const u = await checkForUpdate();
      setUpdate(u ? { kind: "available", update: u } : { kind: "none" });
    } catch (e) {
      setUpdate(silent ? { kind: "idle" } : { kind: "error", message: String(e) });
    }
  }, []);

  useEffect(() => {
    (async () => {
      const s = await db.loadSettings();
      setSettings(s);
      setProjects(await db.listProjects());
      setChats(await db.listChats());
      setVersion(await appVersion().catch(() => ""));
      setLoaded(true);
      refreshModels(s.ollamaUrl);
      if (s.autoUpdate) setTimeout(() => doCheckUpdate(true), 2500);
    })();
  }, [refreshModels, doCheckUpdate]);

  // Re-check Ollama every 15 s while it is offline, so the app recovers by itself.
  useEffect(() => {
    if (ollamaOk !== false) return;
    const t = setInterval(() => refreshModels(settings.ollamaUrl), 15000);
    return () => clearInterval(t);
  }, [ollamaOk, settings.ollamaUrl, refreshModels]);

  // theme
  useEffect(() => {
    const apply = () => {
      const dark =
        settings.theme === "dark" ||
        (settings.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      document.documentElement.classList.toggle("dark", dark);
    };
    apply();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [settings.theme]);

  // ---------- model selection ----------
  const fallbackModel = useMemo(() => {
    const names = models.map((m) => m.name);
    const pick = (m?: string | null) => (m && names.includes(m) ? m : null);
    return pick(activeProject?.model) ?? pick(settings.defaultModel) ?? names[0] ?? "";
  }, [models, activeProject, settings.defaultModel]);

  const currentModel = activeChat?.model || pendingModel || fallbackModel;

  // ---------- messages ----------
  useEffect(() => {
    if (!activeChatId) {
      setMessages([]);
      return;
    }
    db.listMessages(activeChatId).then((m) => {
      if (activeChatRef.current === activeChatId) setMessages(m);
    });
    stickToBottom.current = true;
  }, [activeChatId]);

  const draft = activeChatId ? drafts[activeChatId] : undefined;

  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages, draft?.content, draft?.thinking]);

  const reloadChats = async () => setChats(await db.listChats());

  // ---------- sending ----------
  const buildSystemPrompt = (project: Project | null) => {
    const parts = [settings.systemPrompt.trim()];
    parts.push(`Today's date is ${new Date().toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" })}.`);
    if (project?.instructions.trim()) {
      parts.push(`You are working inside the project "${project.name}". Project instructions:\n${project.instructions.trim()}`);
    }
    return parts.filter(Boolean).join("\n\n");
  };

  const runAssistant = async (chat: Chat, history: Message[], model: string) => {
    const project = projects.find((p) => p.id === chat.project_id) ?? null;
    const payload: ChatMsg[] = [
      { role: "system", content: buildSystemPrompt(project) },
      ...history
        .filter((m) => m.role !== "system" && !(m.role === "assistant" && m.error && !m.content))
        .map((m) => ({ role: m.role, content: m.content }) as ChatMsg),
    ];
    const requestId = db.uid();
    const startedAt = Date.now();
    let content = "";
    let thinking = "";
    setDrafts((d) => ({ ...d, [chat.id]: { requestId, content: "", thinking: "", model } }));

    let pending = false;
    const flush = () => {
      pending = false;
      setDrafts((d) => (d[chat.id]?.requestId === requestId ? { ...d, [chat.id]: { ...d[chat.id], content, thinking } } : d));
    };

    const finish = async (opts: { error?: string; tps?: number | null }) => {
      const msg: Message = {
        id: db.uid(),
        chat_id: chat.id,
        role: "assistant",
        content,
        thinking: thinking || null,
        model,
        error: opts.error ?? null,
        tokens_per_sec: opts.tps ?? null,
        created_at: Math.max(Date.now(), startedAt + 1),
      };
      if (content || opts.error) await db.insertMessage(msg);
      setDrafts((d) => {
        const n = { ...d };
        delete n[chat.id];
        return n;
      });
      if (activeChatRef.current === chat.id) setMessages(await db.listMessages(chat.id));
      await reloadChats();
    };

    await new Promise<void>((resolve) => {
      ollamaChat(
        {
          requestId,
          baseUrl: settings.ollamaUrl,
          model,
          messages: payload,
          temperature: settings.temperature,
          numCtx: settings.numCtx,
        },
        async (ev) => {
          if (ev.type === "token" || ev.type === "thinking") {
            if (ev.type === "token") content += ev.text;
            else thinking += ev.text;
            if (!pending) {
              pending = true;
              requestAnimationFrame(flush);
            }
          } else if (ev.type === "done") {
            const tps = ev.evalCount && ev.evalDurationNs ? ev.evalCount / (ev.evalDurationNs / 1e9) : null;
            await finish({ tps });
            resolve();
          } else if (ev.type === "cancelled") {
            await finish({});
            resolve();
          } else if (ev.type === "error") {
            await finish({ error: ev.message });
            resolve();
          }
        },
      ).catch(async (e) => {
        await finish({ error: String(e) });
        resolve();
      });
    });
  };

  const autoTitle = async (chat: Chat, firstUserText: string, model: string) => {
    const fallback = firstUserText.replace(/\s+/g, " ").slice(0, 48) + (firstUserText.length > 48 ? "…" : "");
    await db.updateChat({ id: chat.id, title: fallback });
    await reloadChats();
    try {
      const t = await ollamaGenerate(settings.ollamaUrl, model, [
        {
          role: "system",
          content:
            "Write a short title (2 to 6 words) for a conversation that starts with the user's message. Reply with the title only, no quotes, no punctuation at the end, in the same language as the message.",
        },
        { role: "user", content: firstUserText.slice(0, 2000) },
      ]);
      const clean = t
        .replace(/<think>[\s\S]*?<\/think>/g, "")
        .trim()
        .split("\n")[0]
        .replace(/^["'#*\s]+|["'*.\s]+$/g, "")
        .slice(0, 60);
      if (clean) {
        await db.updateChat({ id: chat.id, title: clean });
        await reloadChats();
      }
    } catch {
      /* keep fallback */
    }
  };

  const send = async (text: string) => {
    if (!currentModel) return;
    let chat = activeChat;
    const isNew = !chat;
    if (!chat) {
      chat = await db.createChat(activeProjectId, currentModel);
      setPendingModel("");
      await reloadChats();
      setActiveChatId(chat.id);
      activeChatRef.current = chat.id;
    } else if (chat.model !== currentModel) {
      await db.updateChat({ id: chat.id, model: currentModel });
    }
    const userMsg: Message = {
      id: db.uid(),
      chat_id: chat.id,
      role: "user",
      content: text,
      thinking: null,
      model: null,
      error: null,
      tokens_per_sec: null,
      created_at: Date.now(),
    };
    await db.insertMessage(userMsg);
    const history = isNew ? [userMsg] : [...messages, userMsg];
    setMessages(history);
    stickToBottom.current = true;
    const needsTitle = isNew || chat.title === "New chat";
    await runAssistant(chat, history, currentModel);
    if (needsTitle) autoTitle(chat, text, currentModel);
  };

  const regenerate = async () => {
    if (!activeChat || draft) return;
    const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
    if (!lastAssistant) return;
    await db.deleteMessagesFrom(activeChat.id, lastAssistant.created_at);
    const history = messages.filter((m) => m.created_at < lastAssistant.created_at);
    setMessages(history);
    await runAssistant(activeChat, history, currentModel);
  };

  const stop = () => {
    if (draft) ollamaCancel(draft.requestId);
  };

  // ---------- chat / project actions ----------
  const newChat = () => {
    setActiveChatId(null);
    setPendingModel("");
  };

  const onSearch = async (q: string) => {
    if (!q.trim()) setSearchHits(null);
    else setSearchHits(new Set(await db.searchChats(q.trim())));
  };

  const installNow = async () => {
    if (update.kind !== "available") return;
    try {
      setUpdate({ kind: "downloading", percent: null });
      await installUpdate(update.update, (percent) =>
        setUpdate(percent === 100 ? { kind: "installing" } : { kind: "downloading", percent }),
      );
    } catch (e) {
      setUpdate({ kind: "error", message: String(e) });
    }
  };

  if (!loaded) return <div className="h-full bg-zinc-900" />;

  const showList = messages.length > 0 || draft;
  const streaming = !!draft;

  return (
    <div className="flex h-full">
      <Sidebar
        chats={chats}
        projects={projects}
        activeChatId={activeChatId}
        activeProjectId={activeProjectId}
        searchHits={searchHits}
        onSearch={onSearch}
        onNewChat={newChat}
        onSelectChat={(c) => setActiveChatId(c.id)}
        onSelectProject={(p) => {
          setActiveProjectId(p?.id ?? null);
          setActiveChatId(null);
        }}
        onNewProject={() => setProjectDialog({ project: null })}
        onEditProject={(p) => setProjectDialog({ project: p })}
        onRenameChat={async (c, title) => {
          await db.updateChat({ id: c.id, title });
          reloadChats();
        }}
        onDeleteChat={async (c) => {
          if (drafts[c.id]) await ollamaCancel(drafts[c.id].requestId);
          await db.deleteChat(c.id);
          if (activeChatId === c.id) setActiveChatId(null);
          reloadChats();
        }}
        onTogglePin={async (c) => {
          await db.updateChat({ id: c.id, pinned: c.pinned ? 0 : 1 });
          reloadChats();
        }}
        onOpenSettings={() => setShowSettings(true)}
        version={version}
        updateDot={update.kind === "available"}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        {update.kind === "available" && !bannerDismissed && (
          <div className="flex items-center gap-3 bg-sand-500/15 px-4 py-2 text-sm">
            <Download size={16} className="text-sand-400" />
            <span className="flex-1">A new version of CamelAi ({update.update.version}) is ready.</span>
            <button onClick={installNow} className="rounded-md bg-sand-500 px-3 py-1 font-medium text-white hover:bg-sand-400">
              Update now
            </button>
            <button onClick={() => setBannerDismissed(true)} className="text-zinc-500 hover:text-zinc-200">
              <X size={16} />
            </button>
          </div>
        )}
        {(update.kind === "downloading" || update.kind === "installing") && (
          <div className="bg-sand-500/15 px-4 py-2 text-sm">
            {update.kind === "installing"
              ? "Installing the update. CamelAi will restart in a moment…"
              : `Downloading the update${update.percent != null ? ` (${update.percent}%)` : "…"}`}
          </div>
        )}

        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-zinc-200 px-3 dark:border-zinc-800">
          <ModelPicker
            models={models}
            value={currentModel}
            onChange={async (m) => {
              if (activeChat) {
                await db.updateChat({ id: activeChat.id, model: m });
                reloadChats();
              } else setPendingModel(m);
            }}
          />
          {activeProject && (
            <span className="flex items-center gap-1.5 rounded-md bg-zinc-100 px-2 py-1 text-xs text-zinc-500 dark:bg-zinc-800">
              <Folder size={12} /> {activeProject.name}
            </span>
          )}
          <div className="flex-1" />
          <span className="truncate text-sm text-zinc-500">{activeChat?.title}</span>
        </header>

        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto"
          onScroll={(e) => {
            const el = e.currentTarget;
            stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
        >
          {ollamaOk === false && <OllamaHelp reason="offline" onRetry={() => refreshModels(settings.ollamaUrl)} />}
          {ollamaOk && models.length === 0 && <OllamaHelp reason="no-models" onRetry={() => refreshModels(settings.ollamaUrl)} />}

          {showList ? (
            <div className="mx-auto max-w-3xl space-y-6 px-4 py-6">
              {messages.map((m, i) => (
                <MessageView
                  key={m.id}
                  msg={m}
                  isLast={!draft && i === messages.length - 1}
                  onRegenerate={regenerate}
                />
              ))}
              {draft && (
                <MessageView
                  streaming
                  msg={{ role: "assistant", content: draft.content, thinking: draft.thinking, error: null, model: draft.model, tokens_per_sec: null }}
                />
              )}
            </div>
          ) : (
            ollamaOk !== false && (
              <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center px-6 text-center">
                <img src="/logo.svg" alt="" className="mb-4 h-16 w-16 opacity-90" />
                <h1 className="mb-1 text-2xl font-semibold">
                  {activeProject ? activeProject.name : "How can I help you today?"}
                </h1>
                <p className="mb-6 text-sm text-zinc-500">
                  {activeProject
                    ? "New chats here follow this project's instructions."
                    : "Private AI that runs entirely on your computer."}
                </p>
                <div className="grid w-full grid-cols-2 gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      disabled={!currentModel}
                      onClick={() => send(s)}
                      className="rounded-xl border border-zinc-200 px-4 py-3 text-left text-sm text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )
          )}
        </div>

        <Composer
          onSend={send}
          onStop={stop}
          streaming={streaming}
          disabled={!currentModel}
          placeholder={currentModel ? `Message ${currentModel}…` : "Install a model in Ollama to start chatting"}
        />
      </main>

      {showSettings && (
        <SettingsDialog
          settings={settings}
          models={models}
          ollamaOk={ollamaOk}
          version={version}
          update={update}
          onCheckUpdate={() => doCheckUpdate(false)}
          onInstallUpdate={installNow}
          onClose={() => setShowSettings(false)}
          onSave={async (s) => {
            await db.saveSettings(s);
            const urlChanged = s.ollamaUrl !== settings.ollamaUrl;
            setSettings(s);
            setShowSettings(false);
            if (urlChanged) refreshModels(s.ollamaUrl);
          }}
        />
      )}

      {projectDialog && (
        <ProjectDialog
          project={projectDialog.project}
          models={models}
          onClose={() => setProjectDialog(null)}
          onDelete={async () => {
            if (!projectDialog.project) return;
            await db.deleteProject(projectDialog.project.id);
            if (activeProjectId === projectDialog.project.id) setActiveProjectId(null);
            setProjects(await db.listProjects());
            reloadChats();
            setProjectDialog(null);
          }}
          onSave={async (v) => {
            if (projectDialog.project) {
              await db.updateProject({ ...projectDialog.project, ...v });
            } else {
              const p = await db.createProject(v.name, v.instructions, v.model);
              setActiveProjectId(p.id);
              setActiveChatId(null);
            }
            setProjects(await db.listProjects());
            setProjectDialog(null);
          }}
        />
      )}
    </div>
  );
}
