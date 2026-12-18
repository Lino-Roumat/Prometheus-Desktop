import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useState } from "react";
import { ExternalLink } from "./icons";
import { Badge, Button, Segmented, Switch } from "./ui";
import { Row } from "./settingsParts";
import { keyClear, keySet } from "../lib/providers";
import { TAVILY_KEY_ID, TAVILY_KEY_URL, searchService } from "../lib/webSearch";
import type { Settings } from "../lib/types";

/** Settings > Tools & Connectors > Web search: Tavily with a pasted free key by default, SearXNG for advanced users. */
export function WebSearchSettings({ s, onChange }: { s: Settings; onChange: (p: Partial<Settings>) => void }) {
  const service = searchService(s);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const saveKey = async () => {
    setBusy(true);
    setError("");
    try {
      await keySet(TAVILY_KEY_ID, key);
      try {
        // One small search checks the key (it uses 1 of the 1,000 free monthly searches).
        await invoke("web_search", { requestId: "websearch-check-" + Date.now(), service: "tavily", endpoint: "", query: "Prometheus", limit: 1 });
      } catch (e) {
        await keyClear(TAVILY_KEY_ID).catch(() => {});
        throw e;
      }
      setKey("");
      onChange({ webSearchKeySaved: true, webSearchEnabled: true });
    } catch (e) {
      setError(String(e).replace(/^Error:\s*/, ""));
    } finally {
      setBusy(false);
    }
  };
  const removeKey = async () => {
    await keyClear(TAVILY_KEY_ID).catch(() => {});
    onChange({ webSearchKeySaved: false });
  };

  return (
    <>
      <Row title="Web search" desc="Allow the selected model to look things up on the web. It asks you before every search. Off by default.">
        <Switch label="Web search" on={!!s.webSearchEnabled} onChange={(v) => onChange({ webSearchEnabled: v })} />
      </Row>
      <Row title="Search service" desc="Tavily is the easy choice: get a free key and paste it below. SearXNG is for people who run their own search server.">
        <Segmented
          size="sm"
          testIdPrefix="search-service"
          value={service}
          options={[{ value: "tavily", label: "Tavily" }, { value: "searxng", label: "SearXNG (advanced)" }]}
          onChange={(v) => onChange({ webSearchService: v })}
        />
      </Row>
      {service === "tavily" ? (
        s.webSearchKeySaved ? (
          <Row title="Tavily key" desc="Saved in the Windows credential store. Prometheus can use it but never shows it again.">
            <Badge tone="ok">Key saved</Badge>
            <Button variant="ghost" size="md" onClick={removeKey} data-testid="search-key-remove">Remove</Button>
          </Row>
        ) : (
          <Row
            stack
            title="Tavily key"
            desc="Free for 1,000 searches a month, no credit card needed. Sign up at tavily.com, copy the key that starts with “tvly-”, paste it here and press Save."
          >
            <div className="flex items-center gap-2">
              <input
                aria-label="Tavily key"
                className="field flex-1"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={key}
                placeholder="tvly-…"
                onChange={(e) => { setKey(e.target.value); setError(""); }}
                onKeyDown={(e) => { if (e.key === "Enter" && key.trim() && !busy) void saveKey(); }}
              />
              <Button variant="ghost" size="md" icon={<ExternalLink size={14} />} onClick={() => openUrl(TAVILY_KEY_URL)}>
                Get a free key
              </Button>
              <Button variant="primary" size="md" disabled={!key.trim() || busy} onClick={saveKey} data-testid="search-key-save">
                {busy ? "Checking…" : "Save"}
              </Button>
            </div>
            {error && <div className="mt-2 text-[13px] text-err" role="alert">{error}</div>}
          </Row>
        )
      ) : (
        <Row title="SearXNG server" desc="Enter a server with JSON search enabled. Most public servers turn this off, so this is mainly for a server on your own computer.">
          <input aria-label="SearXNG server" className="w-56 rounded-ctl border border-line bg-bg px-3 py-2 text-sm" placeholder="http://localhost:8080" value={s.webSearchUrl ?? ""} onChange={(e) => onChange({ webSearchUrl: e.target.value })} />
        </Row>
      )}
    </>
  );
}
