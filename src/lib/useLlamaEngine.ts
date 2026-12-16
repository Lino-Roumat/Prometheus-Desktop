import { useCallback, useEffect, useRef, useState } from "react";
import type { Settings } from "./types";
import {
  canStart,
  defaultLlamaUrl,
  lastError,
  llamaDetect,
  llamaProbe,
  llamaProvider,
  llamaServerState,
  llamaStart,
  llamaStop,
  sameLlama,
  withLlamaModels,
  type LlamaProbe,
  type LlamaServerState,
  type LlamaStatus,
} from "./llamacpp";

export interface LlamaEngine {
  status: LlamaStatus;
  probe: LlamaProbe | null;
  server: LlamaServerState | null;
  /** why the last start failed, in words */
  error: string | null;
  /** true while Prometheus itself runs llama-server */
  managed: boolean;
  refresh: () => Promise<void>;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  /** tests an address and, when llama-server answers, saves it as the llama.cpp engine */
  connect: (url: string) => Promise<LlamaProbe>;
  detect: () => Promise<LlamaProbe[]>;
  /** forgets the llama.cpp address (models disappear from the menu) */
  disconnect: () => Promise<void>;
}

/** Keeps track of llama.cpp: is it running, what is loaded, and starting/stopping the server Prometheus runs. */
export function useLlamaEngine(settingsRef: React.RefObject<Settings>, patch: (p: Partial<Settings>) => void, loaded: boolean): LlamaEngine {
  const [status, setStatus] = useState<LlamaStatus>("checking");
  const [probe, setProbe] = useState<LlamaProbe | null>(null);
  const [server, setServer] = useState<LlamaServerState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const startedAt = useRef(0);
  const busy = useRef(false);
  const revision = useRef(0);

  const save = useCallback(
    (p: LlamaProbe) => {
      const s = settingsRef.current;
      if (p.state === "ok" && !sameLlama(llamaProvider(s.providers), p.base_url, p.models)) patch({ providers: withLlamaModels(s.providers, p.base_url, p.models) });
    },
    [settingsRef, patch],
  );

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const id = revision.current;
    try {
      const s = settingsRef.current;
      const prov = llamaProvider(s.providers);
      const srv = await llamaServerState().catch(() => null);
      if (id !== revision.current) return;
      setServer(srv);
      const url = srv?.running && srv.port ? defaultLlamaUrl(srv.port) : prov?.baseUrl;
      if (!url) {
        setProbe(null);
        setStatus("off");
        return;
      }
      const p = await llamaProbe(url).catch(() => null);
      if (id !== revision.current) return;
      setProbe(p);
      if (p?.state === "ok") {
        setError(null);
        setStatus("ok");
        save(p);
      } else if (p?.state === "loading") setStatus("loading");
      else if (srv?.running) setStatus("starting");
      else {
        // a server Prometheus started that stopped by itself: say why
        if (srv && srv.exit_code != null && startedAt.current) {
          setError(lastError(srv.log) || `llama-server stopped (code ${srv.exit_code}).`);
          startedAt.current = 0;
        }
        setStatus("down");
      }
    } finally {
      busy.current = false;
    }
  }, [settingsRef, save]);

  const start = useCallback(async () => {
    ++revision.current;
    const c = settingsRef.current.llamacpp;
    setError(null);
    try {
      await llamaStart(c);
      startedAt.current = Date.now();
      setStatus("starting");
      const s = settingsRef.current;
      const url = defaultLlamaUrl(c.port);
      const prov = llamaProvider(s.providers);
      if (!prov || prov.baseUrl !== url) patch({ providers: withLlamaModels(s.providers, url, prov?.baseUrl === url ? prov.models : []) });
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e).replace(/^Error:\s*/, ""));
    }
    await refresh();
  }, [settingsRef, patch, refresh]);

  const stop = useCallback(async () => {
    ++revision.current;
    try { await llamaStop(); } catch (e) { setError(String(e)); return; }
    startedAt.current = 0;
    await refresh();
  }, [refresh]);

  const connect = useCallback(
    async (url: string) => {
      const id = ++revision.current;
      const p = await llamaProbe(url.trim());
      if (id === revision.current && p.state !== "down") {
        const s = settingsRef.current;
        patch({ providers: withLlamaModels(s.providers, p.base_url, p.models) });
        setProbe(p);
        setStatus(p.state === "ok" ? "ok" : "loading");
      }
      return p;
    },
    [settingsRef, patch],
  );

  const disconnect = useCallback(async () => {
    ++revision.current;
    const s = settingsRef.current;
    const prov = llamaProvider(s.providers);
    if (prov) patch({ providers: s.providers.filter((p) => p.id !== prov.id) });
    setProbe(null);
    setError(null);
    setStatus("off");
  }, [settingsRef, patch]);

  const detect = useCallback(() => llamaDetect().catch(() => [] as LlamaProbe[]), []);

  // At start: look for a llama-server that is already running, then start ours if the person asked for that.
  useEffect(() => {
    if (!loaded) return;
    (async () => {
      const s = settingsRef.current;
      if (!llamaProvider(s.providers)) {
        const found = await detect();
        const best = found.find((p) => p.state === "ok") ?? found[0];
        if (best) await connect(best.base_url).catch(() => {});
      }
      await refresh();
      const now = settingsRef.current;
      const srv = await llamaServerState().catch(() => null);
      if (now.llamacpp.autoStart && canStart(now.llamacpp) && !srv?.running) {
        const p = await llamaProbe(defaultLlamaUrl(now.llamacpp.port)).catch(() => null);
        if (!p || p.state === "down") await start();
      }
    })();
    // once, when settings are loaded
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  // Keep checking: often while a model loads, now and then otherwise.
  useEffect(() => {
    if (!loaded || status === "off") return;
    const ms = status === "starting" || status === "loading" ? 1500 : status === "ok" ? 20000 : 10000;
    const t = setInterval(refresh, ms);
    return () => clearInterval(t);
  }, [loaded, status, refresh]);

  return { status, probe, server, error, managed: !!server?.running, refresh, start, stop, connect, detect, disconnect };
}
