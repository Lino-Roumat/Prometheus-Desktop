import { invoke } from "@tauri-apps/api/core";
import { connectorDefinitions, normalizeCatalog, type ConnectorConfig, type ConnectorTool } from "./connectorCore";
import type { Settings } from "./types";
export const testConnector = async (config: ConnectorConfig, token: string, localOnly: boolean) =>
  normalizeCatalog(await invoke<ConnectorTool[]>("connector_test", {kind:config.kind,address:config.address,token:token.trim() || null,localOnly}));
export const disconnectConnector = (config: ConnectorConfig) =>
  invoke<void>("connector_disconnect", {kind:config.kind,address:config.address});
export function availableConnectorTools(settings: Settings, remoteModel: boolean, requestId: string) {
  let sequence = 0;
  return connectorDefinitions(settings.connectors ?? [], !!settings.localToolsOnly, remoteModel, async(config,tool,args,signal)=>{
    const id = requestId + ":" + (++sequence);
    const cancel = () => { void invoke("ollama_cancel",{requestId: id}).catch(()=>{}); };
    signal.addEventListener("abort",cancel,{once:true});
    try {
      if(signal.aborted) throw Error("Connector cancelled.");
      if(config.kind === "github_oauth") return await invoke<string>("github_oauth_call",{requestId:id,name:tool.name,arguments:args,schema:tool.schema,localOnly:!!settings.localToolsOnly});
      return await invoke<string>("connector_call",{requestId: id,kind:config.kind,address:config.address,name:tool.name,arguments:args,schema:tool.schema,localOnly:!!settings.localToolsOnly});
    } finally { signal.removeEventListener("abort",cancel); }
  });
}

export interface GithubConnection { login: string; tools: ConnectorTool[] }
export const startGithubSignIn = (clientId:string,localOnly:boolean) => invoke<{user_code:string;interval:number;expires_in:number}>("github_oauth_start",{clientId,localOnly});
export const pollGithubSignIn = (localOnly:boolean) => invoke<GithubConnection|null>("github_oauth_poll",{localOnly});
export const cancelGithubSignIn = () => invoke<void>("github_oauth_cancel");
export const testGithubSignIn = (localOnly:boolean) => invoke<GithubConnection>("github_oauth_test",{localOnly});
export const disconnectGithubSignIn = () => invoke<void>("github_oauth_disconnect");
