import { useEffect, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Badge, Button, Switch } from "./ui";
import { Row, Soon } from "./settingsParts";
import { connectorLabel, emptyConnector, normalizeEndpoint, normalizeCatalog, type ConnectorConfig, type ConnectorKind } from "../lib/connectorCore";
import { disconnectConnector, testConnector, startGithubSignIn, pollGithubSignIn, cancelGithubSignIn, testGithubSignIn, disconnectGithubSignIn } from "../lib/connectors";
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
    {(["github_oauth","github","mcp"] as const).map(kind=><ConnectorCard key={kind} kind={kind} config={settings.connectors?.find(c=>c.kind===kind) ?? emptyConnector(kind)}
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
  const native=kind==="github_oauth";
  const selectionLimit=native?16:8;
  const [deviceCode,setDeviceCode]=useState("");
  const signing=useRef(false);
  const localRef=useRef(localOnly);
  localRef.current=localOnly;
  useEffect(()=>()=>{ if(signing.current){ signing.current=false; void cancelGithubSignIn().catch(()=>{}); } },[]);
  const cancelSignIn=()=>{
    signing.current=false;
    setDeviceCode("");setNotice("Sign-in cancelled.");
    void cancelGithubSignIn().catch(()=>{});
  };
  useEffect(()=>{ if(localOnly&&signing.current) cancelSignIn(); },[localOnly]);
  const connectNative=async(reconnect=false)=>{
    if(localOnly) return;
    setBusy(true);setNotice("");setFailed(false);
    try {
      let result;
      if(config.connected&&!reconnect) result=await testGithubSignIn(localOnly);
      else {
        signing.current=true;
        const prompt=await startGithubSignIn(localOnly);
        if(!signing.current) { await cancelGithubSignIn(); return; }
        setDeviceCode(prompt.user_code);
        setNotice("Enter the code on GitHub and approve access.");
        void openUrl("https://github.com/login/device").catch(()=>{});
        const deadline=Date.now()+prompt.expires_in*1000;
        while(signing.current && !localRef.current && Date.now()<deadline){
          await new Promise(resolve=>setTimeout(resolve,prompt.interval*1000));
          if(!signing.current||localRef.current) break;
          result=await pollGithubSignIn(localRef.current);
          if(result) break;
        }
        if(!signing.current) return;
        if(!result||localRef.current) { await cancelGithubSignIn(); throw Error("Sign-in expired or was disabled. Try again."); }
        signing.current=false;
      }
      const tools=normalizeCatalog(result.tools);
      const selected=config.connected?config.selected.filter(n=>tools.some(t=>t.name===n)):tools.slice(0,selectionLimit).map(t=>t.name);
      // Refresh newly added read capabilities only when the user explicitly tests the connection.
      if(config.connected && config.selected.includes("get_file")) {
        for(const name of ["repo_tree","read_file_chunk"]) if(tools.some(t=>t.name===name) && !config.tools.some(t=>t.name===name) && !selected.includes(name)) selected.push(name);
      }
      onChange({...config,account:result.login,connected:true,enabled:config.connected?config.enabled:true,tools,selected});
      setNotice("Connected as "+result.login+". "+tools.length+" tools available.");
    } catch(e) {
      if(!signing.current && !config.connected && !reconnect) return;
      if(signing.current){ signing.current=false; void cancelGithubSignIn().catch(()=>{}); }
      setNotice(String(e));setFailed(true);
      if(config.connected) onChange({...config,enabled:false});
    } finally {setDeviceCode("");setBusy(false);}
  };
  const connect=async()=>{
    if(native) { await connectNative(); return; }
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
      if(native) await disconnectGithubSignIn(); else await disconnectConnector(config);
      onChange({...emptyConnector(kind),address:config.address});
      setToken("");setNotice(native ? "Disconnected from Prometheus. To revoke access on GitHub, visit Settings → Applications." : "Disconnected. Stored credential removed.");
    } catch(e) {setNotice(String(e));setFailed(true);}
    finally {setBusy(false);}
  };
  return <section className="border-b border-line py-4" aria-label={label + " connector"}>
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="text-[14px] font-semibold text-tx">{label}</div>
        <p className="mt-1 text-[13px] text-mu">{native ? "Sign in through GitHub to read and update repositories. Install the GitHub App on the repositories you want to use." : kind==="github" ? "Read repositories, issues and pull requests using GitHub’s official MCP server. Create a least-privilege personal access token in GitHub Settings." : "Connect a trusted Streamable HTTP MCP server. Only use servers you trust with your data."}</p>
      </div>
      {config.connected ? <Badge tone={config.enabled && !localOnly ? "ok" : undefined}>{config.enabled && !localOnly ? "Connected" : "Disabled"}</Badge> : <Badge>Not connected</Badge>}
    </div>
    <div className="mt-3 flex flex-col gap-2">
      {kind==="mcp" && <input aria-label="MCP server URL" className="w-full rounded-ctl border border-line bg-bg px-3 py-2 text-sm" placeholder="https://example.org/mcp" value={address} disabled={busy||config.connected} onChange={e=>setAddress(e.target.value)}/>}
      {native ? <>
        {config.account && <p className="text-[13px] text-mu">Signed in as {config.account}</p>}
        {deviceCode && <div className="rounded-ctl border border-line px-3 py-2"><p className="text-[13px] text-mu">Enter this code on GitHub:</p><code className="text-lg font-semibold text-tx select-all">{deviceCode}</code><Button size="sm" variant="secondary" onClick={()=>void openUrl("https://github.com/login/device")}>Open GitHub</Button></div>}
      </> : <input aria-label={label+" access token"} type="password" autoComplete="new-password" spellCheck={false} className="w-full rounded-ctl border border-line bg-bg px-3 py-2 text-sm" placeholder={config.connected ? "New token (optional)" : kind==="github" ? "GitHub personal access token" : "Bearer token (optional)"} value={token} disabled={busy} onChange={e=>setToken(e.target.value)}/>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy||localOnly||(!config.connected&&kind==="github"&&!token.trim())||!address.trim()} onClick={()=>void connect()}>{busy?"Working…":config.connected?"Test connection":"Connect"}</Button>
        {native&&busy&&signing.current&&<Button size="sm" variant="secondary" onClick={cancelSignIn}>Cancel sign-in</Button>}
        {native&&!config.connected&&<Button size="sm" variant="secondary" disabled={busy||localOnly} onClick={()=>void openUrl("https://github.com/apps/prometheus-desktop/installations/new").catch(()=>setNotice("Could not open GitHub. Try again."))}>Install GitHub App</Button>}
        {native&&config.connected&&<Button size="sm" variant="secondary" disabled={busy||localOnly} onClick={()=>void connectNative(true)}>Sign in again</Button>}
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
        <div className="text-[13px] text-mu">Selected tools ({config.selected.length}/{selectionLimit}). Every call requires approval.</div>
        <div className="max-h-44 overflow-y-auto rounded-ctl border border-line px-3 py-2">
          {config.tools.map(tool=><label key={tool.name} className="flex gap-2 py-1 text-[13px] text-tx break-all">
            <input type="checkbox" checked={config.selected.includes(tool.name)} disabled={busy||localOnly||(!config.selected.includes(tool.name)&&config.selected.length>=selectionLimit)}
              onChange={e=>onChange({...config,selected:e.target.checked?[...config.selected,tool.name]:config.selected.filter(n=>n!==tool.name)})}/>
            <span>{tool.name}</span>
          </label>)}
          {!config.tools.length && <span className="text-[13px] text-mu">No supported tools.</span>}
        </div>
      </>}
    </div>
  </section>;
}
