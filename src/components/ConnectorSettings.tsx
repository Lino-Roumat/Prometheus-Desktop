import { useRef, useState } from "react";
import { Badge, Button, Switch } from "./ui";
import { Row, Soon } from "./settingsParts";
import { connectorLabel, emptyConnector, normalizeEndpoint, type ConnectorConfig, type ConnectorKind } from "../lib/connectorCore";
import { disconnectConnector, testConnector } from "../lib/connectors";
import type { Settings } from "../lib/types";

export function ConnectorSettings({settings,onChange}: {settings:Settings;onChange:(patch:Partial<Settings>)=>void}) {
  const configs = useRef(settings.connectors ?? []);
  configs.current = settings.connectors ?? [];
  const change = (config:ConnectorConfig) => {
    configs.current = [...configs.current.filter(c=>c.kind!==config.kind),config];
    onChange({connectors:configs.current});
  };
  return <>
    <Row title="Local-only tools" desc="Block web search and all connectors, even local MCP servers that could forward your data. Model selection is unaffected.">
      <Switch label="Local-only tools" on={!!settings.localToolsOnly} onChange={v=>onChange({localToolsOnly:v})} />
    </Row>
    {(["github","mcp"] as const).map(kind=><ConnectorCard key={kind} kind={kind} config={settings.connectors?.find(c=>c.kind===kind) ?? emptyConnector(kind)}
      localOnly={!!settings.localToolsOnly} onChange={change}/>)}
    <Row title="Gmail" desc="Read and send email with explicit permissions."><Soon /></Row>
    <Row title="Google Calendar" desc="Read and manage events with explicit permissions."><Soon /></Row>
    <Row title="Google Drive" desc="Access approved files with explicit permissions."><Soon /></Row>
  </>;
}

function ConnectorCard({kind,config,localOnly,onChange}:{kind:ConnectorKind;config:ConnectorConfig;localOnly:boolean;onChange:(c:ConnectorConfig)=>void}) {
  const [address,setAddress]=useState(config.address);
  const [token,setToken]=useState("");
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [failed,setFailed]=useState(false);
  const label=connectorLabel(kind);
  const connect=async()=>{
    setBusy(true);setNotice("");setFailed(false);
    try {
      const normalized=normalizeEndpoint(kind,address);
      const tools=await testConnector({...config,address:normalized},token,localOnly);
      const selected=config.connected ? config.selected.filter(n=>tools.some(t=>t.name===n)) : tools.slice(0,8).map(t=>t.name);
      onChange({...config,address:normalized,connected:true,enabled:config.connected?config.enabled:true,tools,selected});
      setAddress(normalized);setNotice(tools.length ? "Connection successful. " + tools.length + " tools found." : "Connected, but no supported tools were found.");
    } catch (e) {
      setNotice(String(e));setFailed(true);
      if(config.connected) onChange({...config,enabled:false});
    } finally {setToken("");setBusy(false);}
  };
  const disconnect=async()=>{
    setBusy(true);setNotice("");setFailed(false);
    // Stop exposing the connector even if deleting its credential fails.
    onChange({...config,enabled:false});
    try {
      await disconnectConnector(config);
      onChange({...emptyConnector(kind),address:config.address});
      setToken("");setNotice("Disconnected. Stored credential removed.");
    } catch(e) {setNotice(String(e));setFailed(true);}
    finally {setBusy(false);}
  };
  return <section className="border-b border-line py-4" aria-label={label + " connector"}>
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="text-[14px] font-semibold text-tx">{label}</div>
        <p className="mt-1 text-[13px] text-mu">{kind==="github" ? "Read repositories, issues and pull requests using GitHub’s official MCP server. Create a least-privilege personal access token in GitHub Settings." : "Connect a trusted Streamable HTTP MCP server. Only use servers you trust with your data."}</p>
      </div>
      {config.connected ? <Badge tone={config.enabled && !localOnly ? "ok" : undefined}>{config.enabled && !localOnly ? "Connected" : "Disabled"}</Badge> : <Badge>Not connected</Badge>}
    </div>
    <div className="mt-3 flex flex-col gap-2">
      {kind==="mcp" && <input aria-label="MCP server URL" className="w-full rounded-ctl border border-line bg-bg px-3 py-2 text-sm" placeholder="https://example.org/mcp" value={address} disabled={busy||config.connected} onChange={e=>setAddress(e.target.value)}/>}
      <input aria-label={label+" access token"} type="password" autoComplete="new-password" spellCheck={false} className="w-full rounded-ctl border border-line bg-bg px-3 py-2 text-sm" placeholder={config.connected ? "New token (optional)" : kind==="github" ? "GitHub personal access token" : "Bearer token (optional)"} value={token} disabled={busy} onChange={e=>setToken(e.target.value)}/>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy||localOnly||(!config.connected&&kind==="github"&&!token.trim())||!address.trim()} onClick={()=>void connect()}>{busy?"Working…":config.connected?"Test connection":"Connect"}</Button>
        {config.connected && <Button size="sm" variant="secondary" disabled={busy} onClick={()=>void disconnect()}>Disconnect</Button>}
      </div>
      {notice && <p role="status" className={failed?"text-[13px] text-red-500 break-words":"text-[13px] text-mu break-words"}>{notice}</p>}
      {config.connected && <>
        <Row title="Enable connector" desc="Allow AI models to discover selected tools.">
          <Switch label={label+" enabled"} disabled={busy||localOnly} on={config.enabled} onChange={enabled=>onChange({...config,enabled})}/>
        </Row>
        <Row title="Allow remote models" desc="Allow connector results to be sent to a remote model. Saved chat replies may still be included in later conversations with remote models.">
          <Switch label={label+" allow remote models"} disabled={busy||localOnly} on={config.allowRemoteModel} onChange={allowRemoteModel=>onChange({...config,allowRemoteModel})}/>
        </Row>
        <div className="text-[13px] text-mu">Selected tools ({config.selected.length}/8). Every call requires approval.</div>
        <div className="max-h-44 overflow-y-auto rounded-ctl border border-line px-3 py-2">
          {config.tools.map(tool=><label key={tool.name} className="flex gap-2 py-1 text-[13px] text-tx break-all">
            <input type="checkbox" checked={config.selected.includes(tool.name)} disabled={busy||localOnly||(!config.selected.includes(tool.name)&&config.selected.length>=8)}
              onChange={e=>onChange({...config,selected:e.target.checked?[...config.selected,tool.name]:config.selected.filter(n=>n!==tool.name)})}/>
            <span>{tool.name}</span>
          </label>)}
          {!config.tools.length && <span className="text-[13px] text-mu">No supported tools.</span>}
        </div>
      </>}
    </div>
  </section>;
}
