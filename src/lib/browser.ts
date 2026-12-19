import { invoke } from "@tauri-apps/api/core";
import type { BrowserBounds, BrowserPage, BrowserText } from "./browserCore";
export const openBrowser=(url:string,bounds:BrowserBounds)=>invoke<void>("browser_open",{url,bounds});
export const layoutBrowser=(bounds:BrowserBounds,visible:boolean)=>invoke<void>("browser_layout",{bounds,visible});
export const closeBrowser=()=>invoke<void>("browser_close");
export const browserStatus=()=>invoke<BrowserPage|null>("browser_status");
export const browserHistory=(action:"back"|"forward"|"reload")=>invoke<void>("browser_history",{action});
export const readBrowserPage=(page:BrowserPage,_signal:AbortSignal)=>invoke<BrowserText>("browser_read_page",{expectedUrl:page.url,expectedRevision:page.revision});
