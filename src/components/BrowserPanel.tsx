import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Globe, RefreshCw, X, MessageCircle, CornerDownLeft } from "lucide-react";
import { Button, IconBtn } from "./ui";
import { openBrowser, layoutBrowser, closeBrowser, browserStatus, browserHistory } from "../lib/browser";
import { normalizeBrowserAddress, type BrowserPage, type BrowserBounds } from "../lib/browserCore";

export function BrowserPanel({visible,blocked,onClose,onAsk,onStatus,askDisabled}:{
  visible:boolean;blocked:boolean;onClose:()=>void;onAsk:()=>void;onStatus:(page:BrowserPage|null)=>void;askDisabled:boolean;
}) {
  const [address,setAddress]=useState("");
  const [page,setPage]=useState<BrowserPage|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const content=useRef<HTMLDivElement>(null);
  const opened=useRef(false);
  const mounted=useRef(false);
  const editing=useRef(false);
  const statusRef=useRef(onStatus);statusRef.current=onStatus;
  const visibleRef=useRef(visible&&!blocked);visibleRef.current=visible&&!blocked;
  const readBounds=():BrowserBounds=>{
    const rect=content.current?.getBoundingClientRect();
    return {x:rect?.x??0,y:rect?.y??0,width:rect?.width??0,height:rect?.height??0};
  };
  const publish=(p:BrowserPage|null)=>{
    if(!mounted.current)return;
    setPage(p);statusRef.current(p);
    if(p&&!editing.current)setAddress(p.url);
  };
  const go=async()=>{
    setError("");setBusy(true);
    try {
      const url=normalizeBrowserAddress(address);
      if(!visibleRef.current)throw Error("Close other dialogs before opening a website.");
      await openBrowser(url,readBounds());
      if(!mounted.current){await closeBrowser();return;}
      opened.current=true;editing.current=false;
      publish(await browserStatus());
    } catch(e){if(mounted.current)setError(String(e));}
    finally{if(mounted.current)setBusy(false);}
  };
  useEffect(()=>{
    mounted.current=true;
    let active=true;let polling=false;let lastLayout="";let lastRead=0;
    const refresh=async()=>{
      if(!active||!opened.current||polling)return;
      polling=true;
      try{
        const bounds=readBounds();
        const show=visibleRef.current&&!document.querySelector('[aria-modal="true"]')&&bounds.width>=80&&bounds.height>=80;
        const key=JSON.stringify({bounds,show});
        if(key!==lastLayout){await layoutBrowser(bounds,show);lastLayout=key;}
        if(Date.now()-lastRead>=650){lastRead=Date.now();publish(await browserStatus());}
      }catch(e){if(active)setError(String(e));}
      finally{polling=false;}
    };
    const observer=new ResizeObserver(()=>void refresh());
    if(content.current)observer.observe(content.current);
    let dialogOpen=!!document.querySelector('[aria-modal="true"]');
    const dialogs=new MutationObserver(()=>{const now=!!document.querySelector('[aria-modal="true"]');if(now!==dialogOpen){dialogOpen=now;void refresh();}});
    dialogs.observe(document.body,{childList:true,subtree:true});
    const interval=setInterval(()=>void refresh(),750);
    window.addEventListener("resize",refresh);
    void refresh();
    return()=>{
      active=false;mounted.current=false;observer.disconnect();dialogs.disconnect();clearInterval(interval);
      window.removeEventListener("resize",refresh);
      statusRef.current(null);
      if(opened.current){opened.current=false;void closeBrowser().catch(()=>{});}
    };
  },[]);
  useEffect(()=>{
    if(!opened.current)return;
    void layoutBrowser(readBounds(),visible&&!blocked&&!document.querySelector('[aria-modal="true"]')).catch(e=>setError(String(e)));
  },[visible,blocked]);
  const history=async(action:"back"|"forward"|"reload")=>{
    setError("");
    try{ editing.current=false;await browserHistory(action); }catch(e){setError(String(e));}
  };
  return <section aria-label="Browser panel" data-testid="browser-panel" className={`${visible?"flex":"hidden"} h-full min-h-0 w-[43%] min-w-[320px] max-w-[820px] shrink-0 flex-col overflow-hidden border-l border-line bg-bg`}>
    <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line px-3">
      <Globe size={16} className="shrink-0 text-ac"/>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-tx">{page?.title||"Browser"}</span>
      <Button size="sm" variant="secondary" disabled={!page||page.loading||askDisabled||blocked} onClick={onAsk} icon={<MessageCircle size={14}/>}>Ask Prometheus</Button>
      <IconBtn label="Close browser" onClick={onClose} size="sm"><X size={17}/></IconBtn>
    </div>
    <div className="flex min-w-0 shrink-0 items-center gap-1 border-b border-line p-2">
      <IconBtn label="Browser back" size="sm" disabled={!page||busy} onClick={()=>void history("back")}><ArrowLeft size={16}/></IconBtn>
      <IconBtn label="Browser forward" size="sm" disabled={!page||busy} onClick={()=>void history("forward")}><ArrowRight size={16}/></IconBtn>
      <IconBtn label="Reload website" size="sm" disabled={!page||busy} onClick={()=>void history("reload")}><RefreshCw size={15}/></IconBtn>
      <form className="flex min-w-0 flex-1 items-center gap-1" onSubmit={e=>{e.preventDefault();void go();}}>
        <input aria-label="Website address" className="min-w-0 flex-1 rounded-ctl border border-line bg-el px-2 py-1.5 text-[13px] text-tx" value={address} placeholder="Enter a website" autoComplete="off" spellCheck={false} onFocus={()=>editing.current=true} onChange={e=>{editing.current=true;setAddress(e.target.value);}}/>
        <button type="submit" disabled={busy||!address.trim()||blocked} className="press flex h-8 w-8 shrink-0 items-center justify-center rounded-btn text-mu hover:bg-hover hover:text-tx disabled:opacity-40" aria-label="Open website"><CornerDownLeft size={15}/></button>
      </form>
    </div>
    {error&&<p role="status" className="shrink-0 break-words border-b border-line px-3 py-2 text-[12px] text-red-500">{error}</p>}
    <div ref={content} className="relative min-h-0 flex-1 overflow-hidden bg-bg" data-testid="browser-content">
      {!page&&<div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <Globe size={36} strokeWidth={1.3} className="text-ac"/>
        <h2 className="text-lg font-semibold">Open a website</h2>
        <p className="max-w-[260px] text-sm text-mu">Browse alongside your chat. Prometheus can read page text only after you approve.</p>
      </div>}
      {page&&blocked&&<div className="flex h-full items-center justify-center text-sm text-mu">Browser paused while a dialog is open.</div>}
    </div>
    <div className="shrink-0 border-t border-line px-3 py-1.5 text-[11px] text-mu">{page?.loading?"Loading website…":"Page content is only shared with AI after approval."}</div>
  </section>;
}
