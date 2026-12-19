//! The interactive browser is a native child webview, not an iframe or an app renderer.
//! Only the trusted main webview can operate it. No arbitrary scripts or page IPC.
use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex as StdMutex, atomic::{AtomicBool, AtomicU64, Ordering}};
use std::time::Duration;
use tauri::{AppHandle, LogicalPosition, LogicalSize, Manager, State, Url, WebviewUrl};
use tauri::webview::{WebviewBuilder, NewWindowResponse, PermissionResponse, PageLoadEvent};
use tokio::sync::{Mutex, oneshot};

const LABEL: &str = "prometheus-browser";

#[derive(Default)]
pub struct BrowserState {
    operation: Mutex<()>,
    revision: Arc<AtomicU64>,
    loading: Arc<AtomicBool>,
    title: Arc<StdMutex<String>>,
}
#[derive(Clone, Copy, Deserialize)]
pub struct BrowserBounds { x: f64, y: f64, width: f64, height: f64 }
#[derive(Serialize)]
pub struct BrowserStatus { url: String, title: String, revision: u64, loading: bool }
#[derive(Deserialize, Serialize)]
pub struct PageText { title: String, text: String }

fn permitted_url(u: &Url) -> bool {
    // The browser is for public HTTPS origins, never privileged app/local URLs.
    let Some(host) = u.host_str() else { return false; };
    let host = host.to_ascii_lowercase();
    u.scheme() == "https" && u.username().is_empty() && u.password().is_none()
        && !host.ends_with('.') && host.contains('.') && !host.starts_with('[')
        && host.parse::<std::net::IpAddr>().is_err()
        && !host.ends_with(".localhost") && !host.ends_with(".local")
        && !host.ends_with(".internal") && !host.ends_with(".home.arpa")
}
fn parse_url(input: &str) -> Result<Url, String> {
    if input.len() > 4096 { return Err("URL is too long.".into()); }
    let u=Url::parse(input).map_err(|_| "Enter a valid HTTPS website address.")?;
    if !permitted_url(&u) { return Err("Only public HTTPS websites are supported. Local and app URLs are blocked.".into()); }
    Ok(u)
}
fn validated_bounds(app:&AppHandle, b:BrowserBounds) -> Result<(LogicalPosition<f64>,LogicalSize<f64>),String> {
    let win=app.get_window("main").ok_or("Main window is unavailable.")?;
    let size=win.inner_size().map_err(|_|"Could not measure browser panel.")?;
    let scale=win.scale_factor().map_err(|_|"Could not measure browser panel.")?;
    let w=size.width as f64/scale;
    let h=size.height as f64/scale;
    if ![b.x,b.y,b.width,b.height].iter().all(|n|n.is_finite())
        || b.x<0.0 || b.y<0.0 || b.width<80.0 || b.height<80.0
        || b.x+b.width>w+3.0 || b.y+b.height>h+3.0 || b.y<24.0 {
        return Err("Browser panel is too small or outside the window.".into());
    }
    Ok((LogicalPosition::new(b.x,b.y),LogicalSize::new(b.width.min(w-b.x),b.height.min(h-b.y))))
}
fn get(app:&AppHandle)->Result<tauri::Webview,String> { app.get_webview(LABEL).ok_or("Open a website in the browser first.".into()) }
fn layout(app:&AppHandle, bounds:BrowserBounds, visible:bool)->Result<(),String> {
    let Some(view)=app.get_webview(LABEL) else {return Ok(());};
    if !visible { return view.hide().map_err(|_|"Could not hide browser.".into()); }
    let (pos,size)=validated_bounds(app,bounds)?;
    view.set_position(pos).map_err(|_|"Could not position browser.")?;
    view.set_size(size).map_err(|_|"Could not resize browser.")?;
    view.show().map_err(|_|"Could not show browser.".into())
}
fn invalidate(s:&BrowserState) {
    s.revision.fetch_add(1,Ordering::SeqCst);
    s.loading.store(true,Ordering::SeqCst);
    if let Ok(mut title)=s.title.lock(){title.clear();}
}
#[tauri::command]
pub async fn browser_open(app:AppHandle,state:State<'_,BrowserState>,url:String,bounds:BrowserBounds)->Result<(),String> {
    let u=parse_url(&url)?;
    let (pos,size)=validated_bounds(&app,bounds)?;
    let _operation=state.operation.lock().await;
    invalidate(&state);
    if let Some(view)=app.get_webview(LABEL) {
        view.navigate(u).map_err(|_|"Could not open website.")?;
        return layout(&app,bounds,true);
    }
    let window=app.get_window("main").ok_or("Main window is unavailable.")?;
    let directory=app.path().app_data_dir().map_err(|_|"Could not open browser profile.")?.join("browser-profile");
    std::fs::create_dir_all(&directory).map_err(|_|"Could not create browser profile.")?;
    let revision=state.revision.clone();
    let loading=state.loading.clone();
    let title=state.title.clone();
    let title_on_change=title.clone();
    let rev_nav=revision.clone();
    let builder=WebviewBuilder::new(LABEL,WebviewUrl::External(u))
        .data_directory(directory)
        .on_navigation(move |url|{
            if !permitted_url(url) {return false;}
            rev_nav.fetch_add(1,Ordering::SeqCst);
            if let Ok(mut t)=title.lock(){t.clear();}
            true
        })
        .on_page_load(move |_,payload|{
            revision.fetch_add(1,Ordering::SeqCst);
            loading.store(matches!(payload.event(),PageLoadEvent::Started),Ordering::SeqCst);
        })
        .on_document_title_changed(move |_,value|{if let Ok(mut t)=title_on_change.lock(){*t=value.chars().take(180).collect();}})
        .on_new_window(|_,_|NewWindowResponse::Deny)
        .on_permission_request(|_,_|PermissionResponse::Deny)
        .on_download(|_,_|false);
    window.add_child(builder,pos,size).map_err(|_|"Could not open the isolated browser.")?;
    Ok(())
}
#[tauri::command]
pub async fn browser_layout(app:AppHandle,state:State<'_,BrowserState>,bounds:BrowserBounds,visible:bool)->Result<(),String> {
    let _operation=state.operation.lock().await;
    layout(&app,bounds,visible)
}
#[tauri::command]
pub async fn browser_close(app:AppHandle,state:State<'_,BrowserState>)->Result<(),String> {
    let _operation=state.operation.lock().await;
    invalidate(&state);
    if let Some(view)=app.get_webview(LABEL) {
        let _=view.hide();
        view.close().map_err(|_|"Could not close browser.")?;
    }
    Ok(())
}
#[tauri::command]
pub async fn browser_status(app:AppHandle,state:State<'_,BrowserState>)->Result<Option<BrowserStatus>,String> {
    let Some(view)=app.get_webview(LABEL) else {return Ok(None);};
    let u=view.url().map_err(|_|"Could not read browser address.")?;
    if !permitted_url(&u) {return Ok(None);}
    let title=state.title.lock().map_err(|_|"Browser status unavailable.")?.clone();
    Ok(Some(BrowserStatus{url:u.to_string(),title,revision:state.revision.load(Ordering::SeqCst),loading:state.loading.load(Ordering::SeqCst)}))
}
#[tauri::command]
pub async fn browser_history(app:AppHandle,state:State<'_,BrowserState>,action:String)->Result<(),String> {
    let _operation=state.operation.lock().await;
    let view=get(&app)?;
    match action.as_str() {
        "back"=>view.eval("history.back()"),
        "forward"=>view.eval("history.forward()"),
        "reload"=>view.reload(),
        _=>return Err("Unknown browser action.".into())
    }.map_err(|_|"Browser navigation failed.".into())
}

// Fixed, read-only snapshot. Reads rendered text in the top-level document only,
// excluding form controls, editable regions, hidden elements, scripts and iframes.
// The result is untrusted website data; no page content is ever executed by the app.
const READ_PAGE:&str=r#"(() => {
  const b=document.body;
  if (!b) return {title:'',text:''};
  const walker=document.createTreeWalker(b,NodeFilter.SHOW_TEXT);
  const chunks=[]; let count=0, size=0;
  while (walker.nextNode() && count++<12000 && size<6000) {
    const n=walker.currentNode, p=n.parentElement;
    if (!p || p.closest('script,style,noscript,template,form,input,textarea,select,button,[contenteditable],[hidden],[aria-hidden="true"]')) continue;
    const s=getComputedStyle(p);
    if(s.display==='none'||s.visibility!=='visible'||!p.getClientRects().length) continue;
    let hidden=false;
    for(let a=p;a&&a!==b.parentElement;a=a.parentElement){if(getComputedStyle(a).opacity==='0'){hidden=true;break;}}
    if(hidden) continue;
    const value=(n.nodeValue||'').trim();
    if(value){const part=value.slice(0,6000-size);chunks.push(part);size+=part.length+1;}
  }
  return {title:(document.title||'').slice(0,180),text:chunks.join('\n').slice(0,6000)};
})()"#;

#[tauri::command]
pub async fn browser_read_page(app:AppHandle,state:State<'_,BrowserState>,expected_url:String,expected_revision:u64)->Result<PageText,String> {
    let approved=parse_url(&expected_url)?;
    let _operation=state.operation.lock().await;
    let view=get(&app)?;
    let unchanged=||state.revision.load(Ordering::SeqCst)==expected_revision && !state.loading.load(Ordering::SeqCst)
        && view.url().ok().as_ref()==Some(&approved);
    if !unchanged(){return Err("The browser page changed or is still loading. Ask again.".into());}
    let (tx,rx)=oneshot::channel::<String>();
    let sender=StdMutex::new(Some(tx));
    view.eval_with_callback(READ_PAGE,move |json|{
        if let Ok(mut slot)=sender.lock(){if let Some(tx)=slot.take(){let _=tx.send(json);}}
    }).map_err(|_|"Could not read the page.")?;
    let json=tokio::time::timeout(Duration::from_secs(5),rx).await.map_err(|_|"Page reading timed out.")?.map_err(|_|"Page reading failed.")?;
    if !unchanged(){return Err("The browser page changed while reading. Ask again.".into());}
    if json.len()>128_000 {return Err("Page response was too large.".into());}
    let page:PageText=serde_json::from_str(&json).map_err(|_|"Page did not return readable text.")?;
    Ok(PageText{title:page.title.chars().take(180).collect(),text:page.text.chars().take(6000).collect()})
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn only_https_sites_not_app_or_local_or_credentials() {
        assert!(parse_url("https://github.com/Lino-Roumat/Prometheus-Desktop").is_ok());
        for u in ["http://github.com","https://tauri.localhost","https://localhost","https://127.0.0.1","https://[::1]","file:///C:/Users","javascript:alert(1)","https://u:p@github.com","https://example.local","https://foo.internal"] {
            assert!(parse_url(u).is_err(),"{u}");
        }
    }
}
