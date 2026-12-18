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
      return await invoke<string>("connector_call",{requestId: id,kind:config.kind,address:config.address,name:tool.name,arguments:args,schema:tool.schema,localOnly:!!settings.localToolsOnly});
    } finally { signal.removeEventListener("abort",cancel); }
  });
}
