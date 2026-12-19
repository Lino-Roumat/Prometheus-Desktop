//! GitHub App device authorization and a small, explicit REST tool catalog.
//! No client secret, private key, arbitrary HTTP requests, or token exposure.
use crate::{ollama::StreamRegistry, provider_core::cancelled};
use futures_util::future::{select, Either};
use reqwest::{Client, Method, Url, Response};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{sync::{Arc, atomic::{AtomicBool, Ordering}}, time::{Duration, Instant, SystemTime, UNIX_EPOCH}};
use tauri::State;
use tokio::sync::Mutex;

// Public GitHub App identifier; never embed an app secret or private key.
const APP_CLIENT_ID: &str = "Iv23liNMMjGcSJMcF5DF";
const API: &str = "https://api.github.com/";
const DEVICE: &str = "https://github.com/login/device/code";
const TOKEN: &str = "https://github.com/login/oauth/access_token";

#[derive(Default)]
pub struct GithubAuth { flow: Mutex<Option<DeviceFlow>>, cancelled: AtomicBool }
struct DeviceFlow { client_id: String, device_code: String, expires: Instant, next_poll: Instant, interval: Duration }
#[derive(Serialize)]
pub struct DevicePrompt { user_code: String, interval: u64, expires_in: u64 }
#[derive(Serialize, Deserialize)]
struct Credential { client_id: String, access: String, refresh: Option<String>, expires: u64 }
#[derive(Serialize)]
pub struct Tool { name: &'static str, description: &'static str, schema: Value }
#[derive(Serialize)]
pub struct Connection { login: String, tools: Vec<Tool> }

fn allowed(local_only: bool) -> Result<(), String> {
    if local_only { Err("GitHub is disabled in local-only tools mode.".into()) } else { Ok(()) }
}
fn now() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs() }
fn client() -> Result<Client, String> {
    Client::builder().timeout(Duration::from_secs(15)).connect_timeout(Duration::from_secs(6))
        .redirect(reqwest::redirect::Policy::none()).no_proxy().build().map_err(|_| "Could not initialize GitHub connection.".into())
}
fn key() -> Result<keyring::Entry, String> {
    keyring::Entry::new("Prometheus", "connector:github-oauth").map_err(|_| "Could not open credential store.".into())
}
fn save(c: &Credential) -> Result<(), String> {
    key()?.set_password(&serde_json::to_string(c).map_err(|_| "Could not encode GitHub credential.")?)
        .map_err(|_| "Could not save GitHub credential.".into())
}
fn load() -> Result<Credential, String> {
    let v = key()?.get_password().map_err(|_| "Sign in to GitHub in Settings first.")?;
    serde_json::from_str(&v).map_err(|_| "GitHub credential unavailable. Sign in again.".into())
}
async fn bounded(mut r: Response) -> Result<Value, String> {
    let mut bytes = Vec::new();
    while let Some(chunk) = r.chunk().await.map_err(|_| "Could not read GitHub response.")? {
        if bytes.len() + chunk.len() > 1024 * 1024 { return Err("GitHub response exceeded 1 MB.".into()); }
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes).map_err(|_| "Invalid GitHub response.".into())
}
async fn oauth(client: &Client, url: &str, fields: &[(&str, &str)]) -> Result<Value, String> {
    let r = client.post(url).header("Accept", "application/json").form(fields).send().await
        .map_err(|_| "GitHub authorization service unavailable.")?;
    // OAuth errors may use either a success or error HTTP status.
    let status = r.status();
    let value = bounded(r).await?;
    if !status.is_success() && value["error"].as_str().is_none() {
        return Err(format!("GitHub authorization returned HTTP {}.", status.as_u16()));
    }
    Ok(value)
}
fn parse_credential(client_id: &str, v: &Value) -> Result<Credential, String> {
    let access = v["access_token"].as_str().filter(|s| s.starts_with("ghu_") && s.len() <= 4096 && !s.chars().any(char::is_whitespace))
        .ok_or("GitHub did not issue a user access token. Use a GitHub App with Device Flow enabled.")?;
    let refresh = v["refresh_token"].as_str().filter(|s| s.starts_with("ghr_") && s.len() <= 4096 && !s.chars().any(char::is_whitespace)).map(str::to_string);
    let expires = v["expires_in"].as_u64().map(|n| now().saturating_add(n)).unwrap_or(u64::MAX);
    if expires != u64::MAX && refresh.is_none() { return Err("GitHub did not issue a refresh token. Sign in again.".into()); }
    Ok(Credential { client_id: client_id.into(), access: access.into(), refresh, expires })
}
async fn current(client: &Client) -> Result<Credential, String> {
    let c = load()?;
    if c.expires > now().saturating_add(60) { return Ok(c); }
    let refresh = c.refresh.as_deref().ok_or("GitHub session expired. Sign in again.")?;
    let v = oauth(client, TOKEN, &[("client_id", &c.client_id), ("grant_type", "refresh_token"), ("refresh_token", refresh)]).await?;
    let next = parse_credential(&c.client_id, &v).map_err(|_| "GitHub session expired. Sign in again.")?;
    save(&next)?;
    Ok(next)
}
fn url(parts: &[&str]) -> Result<Url, String> {
    if parts.iter().any(|s| s.is_empty() || *s == "." || *s == ".." || s.chars().any(char::is_control)) {
        return Err("Invalid GitHub path.".into());
    }
    let mut u = Url::parse(API).map_err(|_| "Invalid GitHub API URL.")?;
    u.path_segments_mut().map_err(|_| "Invalid GitHub API URL.")?.pop_if_empty().extend(parts.iter().copied());
    Ok(u)
}
async fn rest(client: &Client, c: &Credential, method: Method, u: Url, body: Option<Value>) -> Result<Value, String> {
    let mut r = client.request(method, u).header("User-Agent", "Prometheus-Desktop")
        .header("Accept", "application/vnd.github+json").header("X-GitHub-Api-Version", "2022-11-28").bearer_auth(&c.access);
    if let Some(b) = body { r = r.json(&b); }
    let response = r.send().await.map_err(|_| "GitHub API unavailable. If this was a write, check GitHub before retrying.")?;
    match response.status().as_u16() {
        401 => Err("GitHub session invalid or expired. Sign in again.".into()),
        403 | 404 => Err("GitHub denied access or the resource was not found. Check the app installation and permissions.".into()),
        422 => Err("GitHub rejected the input or the resource already exists.".into()),
        429 => Err("GitHub rate limit reached. Try again later.".into()),
        status if !response.status().is_success() => Err(format!("GitHub returned HTTP {status}.")),
        _ => bounded(response).await,
    }
}
async fn connection(client: &Client, c: &Credential) -> Result<Connection, String> {
    let v = rest(client,c,Method::GET,url(&["user"])?,None).await?;
    let login = v["login"].as_str().ok_or("Could not verify GitHub account.")?.to_string();
    Ok(Connection { login, tools: catalog() })
}

#[tauri::command]
pub async fn github_oauth_start(local_only: bool, state: State<'_, GithubAuth>) -> Result<DevicePrompt, String> {
    allowed(local_only)?;
    let mut flow = state.inner().flow.lock().await;
    *flow = None;
    state.cancelled.store(false, Ordering::SeqCst);
    let v = oauth(&client()?, DEVICE, &[("client_id", APP_CLIENT_ID)]).await?;
    if state.cancelled.load(Ordering::SeqCst) { return Err("GitHub sign-in cancelled.".into()); }
    let device_code = v["device_code"].as_str().filter(|s| !s.is_empty() && s.len() <= 1024).ok_or("Could not start GitHub sign-in. Check the Client ID and Device Flow setting.")?.to_string();
    let user_code = v["user_code"].as_str().filter(|s| !s.is_empty() && s.len() <= 32 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')).ok_or("Invalid GitHub device code.")?.to_string();
    if v["verification_uri"].as_str() != Some("https://github.com/login/device") { return Err("Unexpected GitHub verification URL.".into()); }
    let expires_in = v["expires_in"].as_u64().filter(|n| (1..=1800).contains(n)).ok_or("Invalid GitHub sign-in expiry.")?;
    let interval = v["interval"].as_u64().unwrap_or(5).clamp(5,60);
    let tick = Instant::now();
    *flow = Some(DeviceFlow { client_id: APP_CLIENT_ID.into(), device_code, expires: tick + Duration::from_secs(expires_in), next_poll: tick + Duration::from_secs(interval), interval: Duration::from_secs(interval) });
    Ok(DevicePrompt { user_code, interval, expires_in })
}
#[tauri::command]
pub async fn github_oauth_poll(local_only: bool, state: State<'_, GithubAuth>) -> Result<Option<Connection>, String> {
    allowed(local_only)?;
    let mut guard = state.inner().flow.lock().await;
    if state.cancelled.load(Ordering::SeqCst) { *guard = None; return Err("GitHub sign-in cancelled.".into()); }
    let f = guard.as_mut().ok_or("Start GitHub sign-in again.")?;
    if Instant::now() >= f.expires { *guard = None; return Err("GitHub sign-in expired. Try again.".into()); }
    if Instant::now() < f.next_poll { return Ok(None); }
    f.next_poll = Instant::now() + f.interval;
    let http = client()?;
    let v = oauth(&http,TOKEN,&[("client_id",&f.client_id),("device_code",&f.device_code),("grant_type","urn:ietf:params:oauth:grant-type:device_code")]).await?;
    match v["error"].as_str() {
        Some("authorization_pending") => return Ok(None),
        Some("slow_down") => { f.interval += Duration::from_secs(5); f.next_poll = Instant::now() + f.interval; return Ok(None); },
        Some(_) => { *guard = None; return Err("GitHub sign-in was denied or expired. Try again.".into()); },
        None => (),
    }
    let c = parse_credential(&f.client_id,&v)?;
    *guard = None;
    let connected = connection(&http,&c).await?;
    if state.cancelled.load(Ordering::SeqCst) { return Err("GitHub sign-in cancelled.".into()); }
    save(&c)?;
    Ok(Some(connected))
}
#[tauri::command]
pub async fn github_oauth_cancel(state: State<'_, GithubAuth>) -> Result<(), String> {
    state.cancelled.store(true, Ordering::SeqCst);
    *state.inner().flow.lock().await = None;
    Ok(())
}
#[tauri::command]
pub async fn github_oauth_test(local_only: bool, state: State<'_, GithubAuth>) -> Result<Connection, String> {
    allowed(local_only)?;
    let _guard = state.inner().flow.lock().await;
    let http = client()?;
    let c = current(&http).await?;
    connection(&http,&c).await
}
#[tauri::command]
pub async fn github_oauth_disconnect(state: State<'_, GithubAuth>) -> Result<(), String> {
    state.cancelled.store(true, Ordering::SeqCst);
    let mut guard = state.inner().flow.lock().await;
    *guard = None;
    match key()?.delete_credential() { Ok(()) | Err(keyring::Error::NoEntry) => Ok(()), Err(_) => Err("Could not remove GitHub credential.".into()) }
}

fn tool(name: &'static str, description: &'static str, props: &[(&str, &str)], required: &[&str]) -> Tool {
    let mut properties = serde_json::Map::new();
    for (name, kind) in props { properties.insert((*name).into(),json!({"type":kind})); }
    Tool { name, description, schema: json!({"type":"object","properties":properties,"required":required,"additionalProperties":false}) }
}
fn catalog() -> Vec<Tool> {
    vec![
        tool("list_repositories","List repositories accessible to the signed-in user.",&[],&[]),
        tool("get_branch","Read a branch and its current commit SHA.",&[("owner","string"),("repo","string"),("branch","string")],&["owner","repo","branch"]),
        tool("get_file","Read the beginning of a text file and its blob SHA on the requested branch. For larger files use read_file_chunk.",&[("owner","string"),("repo","string"),("path","string"),("branch","string")],&["owner","repo","path","branch"]),
        tool("repo_tree","List repository paths on a branch or commit. Start with offset 0; follow next_offset to inspect additional paths.",&[("owner","string"),("repo","string"),("ref","string"),("offset","integer")],&["owner","repo","ref"]),
        tool("read_file_chunk","Read a text file in bounded chunks. Start at offset 0 and follow next_offset until null.",&[("owner","string"),("repo","string"),("path","string"),("branch","string"),("offset","integer")],&["owner","repo","path","branch"]),
        tool("create_repository","Create a personal repository; explicitly choose private or public.",&[("name","string"),("description","string"),("private","boolean")],&["name","private"]),
        tool("create_branch","Create a branch from an existing commit SHA.",&[("owner","string"),("repo","string"),("branch","string"),("sha","string")],&["owner","repo","branch","sha"]),
        tool("write_file","Commit a small UTF-8 file to an explicit branch. Supply the existing blob SHA when updating.",&[("owner","string"),("repo","string"),("branch","string"),("path","string"),("message","string"),("content","string"),("sha","string")],&["owner","repo","branch","path","message","content"]),
        tool("create_pull_request","Open a draft pull request from head to base.",&[("owner","string"),("repo","string"),("head","string"),("base","string"),("title","string"),("body","string")],&["owner","repo","head","base","title"]),
        tool("create_release","Create a release for an existing tag. Set draft true to preview before publishing.",&[("owner","string"),("repo","string"),("tag","string"),("name","string"),("body","string"),("draft","boolean")],&["owner","repo","tag","draft"]),
        tool("get_repository","Read repository metadata and default branch.",&[("owner","string"),("repo","string")],&["owner","repo"]),
        tool("create_issue","Create an issue on a repository.",&[("owner","string"),("repo","string"),("title","string"),("body","string")],&["owner","repo","title"]),
    ]
}
fn validate(tool: &Tool, a: &Value, schema: &Value) -> Result<(), String> {
    if schema != &tool.schema { return Err("Tool schema changed. Test connection in Settings.".into()); }
    let args = a.as_object().ok_or("Invalid GitHub arguments.")?;
    if a.to_string().len() > 1800 { return Err("GitHub arguments exceed the allowed size.".into()); }
    for k in tool.schema["required"].as_array().unwrap() {
        if !args.contains_key(k.as_str().unwrap()) { return Err("Required GitHub argument missing.".into()); }
    }
    for (k,v) in args {
        match tool.schema["properties"][k]["type"].as_str() {
            Some("string") if v.is_string() => (),
            Some("boolean") if v.is_boolean() => (),
            Some("integer") if v.as_u64().is_some_and(|n| n <= 1_000_000) => (),
            _ => return Err("Unknown or invalid GitHub argument.".into())
        }
    }
    Ok(())
}
fn encode(s: &str) -> String {
    const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::new();
    for b in s.as_bytes().chunks(3) {
        let n = (u32::from(b[0]) << 16) | (u32::from(*b.get(1).unwrap_or(&0)) << 8) | u32::from(*b.get(2).unwrap_or(&0));
        for i in 0..4 {
            out.push(if i >= b.len()+1 { '=' } else { ALPHABET[((n >> (18-6*i)) & 63) as usize] as char });
        }
    }
    out
}
fn decode_text(s: &str) -> Option<String> {
    let mut bytes=Vec::new(); let mut acc=0u32; let mut bits=0u32;
    for b in s.bytes() {
        let n=match b { b'A'..=b'Z'=>b-b'A', b'a'..=b'z'=>b-b'a'+26, b'0'..=b'9'=>b-b'0'+52, b'+'=>62, b'/'=>63, b'='=>break, b'\r'|b'\n'|b' '=>continue, _=>return None };
        acc=(acc<<6)|u32::from(n); bits+=6;
        if bits>=8 { bits-=8; bytes.push((acc>>bits) as u8); }
    }
    String::from_utf8(bytes).ok().filter(|s|!s.contains('\0'))
}
fn named(s: &str) -> bool { !s.is_empty() && s.len() <= 100 && s != "." && s != ".." && s.bytes().all(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b)) }
fn sha(s: &str) -> bool { s.len() == 40 && s.bytes().all(|b| b.is_ascii_hexdigit()) }
fn route(name: &str, a: &Value) -> Result<(Method, Url, Option<Value>), String> {
    let s = |k: &str| a[k].as_str().unwrap_or("");
    if name == "list_repositories" {
        let mut u=url(&["user","repos"])?;u.query_pairs_mut().append_pair("per_page","20").append_pair("sort","updated");
        return Ok((Method::GET,u,None));
    }
    if name == "create_repository" {
        if !named(s("name")) { return Err("Invalid repository name.".into()); }
        return Ok((Method::POST,url(&["user","repos"])?,Some(json!({"name":s("name"),"description":s("description"),"private":a["private"],"auto_init":true}))));
    }
    if !named(s("owner")) || !named(s("repo")) { return Err("Invalid GitHub repository.".into()); }
    let p = ["repos",s("owner"),s("repo")];
    let mut parts = p.to_vec();
    let (method, body) = match name {
        "get_repository" => (Method::GET,None),
        "get_branch" => { parts.extend(["branches",s("branch")]); (Method::GET,None) },
        "create_branch" => {
            if s("branch").is_empty() || !sha(s("sha")) { return Err("A branch name and full commit SHA are required.".into()); }
            parts.extend(["git","refs"]); (Method::POST,Some(json!({"ref":format!("refs/heads/{}",s("branch")),"sha":s("sha")})))
        },
        "repo_tree" => {
            if s("ref").is_empty() { return Err("A branch or commit ref is required.".into()); }
            parts.extend(["git","trees",s("ref")]);
            let mut u=url(&parts)?;u.query_pairs_mut().append_pair("recursive","1");
            return Ok((Method::GET,u,None));
        },
        "get_file" | "read_file_chunk" | "write_file" => {
            let path=s("path"); let branch=s("branch");
            if branch.is_empty() || path.is_empty() || path.contains('\\') || path.split('/').any(|p| p.is_empty() || p=="." || p=="..") { return Err("An explicit branch and valid file path are required.".into()); }
            parts.push("contents"); parts.extend(path.split('/'));
            if name=="get_file" || name=="read_file_chunk" {
                let mut u=url(&parts)?;u.query_pairs_mut().append_pair("ref",branch);
                return Ok((Method::GET,u,None));
            }
            if path.to_ascii_lowercase().starts_with(".github/workflows/") { return Err("Workflow editing is not supported.".into()); }
            let mut body=json!({"branch":branch,"message":s("message"),"content":encode(s("content"))});
            if a.get("sha").is_some() { if !sha(s("sha")) { return Err("Invalid existing blob SHA.".into()); } body["sha"]=a["sha"].clone(); }
            (Method::PUT,Some(body))
        },
        "create_pull_request" => { parts.push("pulls"); (Method::POST,Some(json!({"head":s("head"),"base":s("base"),"title":s("title"),"body":s("body"),"draft":true}))) },
        "create_release" => { parts.extend(["releases"]); (Method::POST,Some(json!({"tag_name":s("tag"),"name":s("name"),"body":s("body"),"draft":a["draft"]}))) },
        "create_issue" => { parts.push("issues"); (Method::POST,Some(json!({"title":s("title"),"body":s("body")}))) },
        _ => return Err("GitHub tool is not supported.".into())
    };
    Ok((method,url(&parts)?,body))
}
fn output(name:&str, v:Value, c:&Credential, args:&Value) -> String {
    let offset=args["offset"].as_u64().unwrap_or(0) as usize;
    let summary=if name=="list_repositories" {
        json!(v.as_array().into_iter().flatten().map(|r|json!({"full_name":r["full_name"],"private":r["private"],"default_branch":r["default_branch"],"html_url":r["html_url"]})).collect::<Vec<_>>())
    } else if name=="get_repository" || name=="create_repository" {
        json!({"full_name":v["full_name"],"private":v["private"],"default_branch":v["default_branch"],"html_url":v["html_url"]})
    } else if name=="get_branch" { json!({"name":v["name"],"sha":v["commit"]["sha"]}) }
    else if name=="write_file" { json!({"sha":v["content"]["sha"],"commit":v["commit"]["sha"],"html_url":v["content"]["html_url"]}) }
    else if name=="repo_tree" {
        let entries=v["tree"].as_array().map(Vec::as_slice).unwrap_or(&[]);
        let mut paths=Vec::new();
        let mut size=0;
        for entry in entries.iter().skip(offset).take(100) {
            let item=json!({"path":entry["path"],"type":entry["type"],"size":entry["size"]});
            let len=item.to_string().len()+1;
            if size+len>5500 { break; }
            size+=len;paths.push(item);
        }
        let end=offset.saturating_add(paths.len());
        let next=if end<entries.len() && !paths.is_empty(){Some(end)}else{None};
        json!({"ref":args["ref"],"sha":v["sha"],"paths":paths,"total_returned_by_github":entries.len(),"next_offset":next,"github_truncated":v["truncated"]})
    }
    else if name=="get_file" || name=="read_file_chunk" {
        match v["content"].as_str().and_then(decode_text) {
            Some(data)=>{
                let total=data.chars().count();
                // Bound the escaped JSON, not just character count, so paging never emits broken JSON.
                let mut content=String::new();
                let mut size=0;
                for ch in data.chars().skip(offset).take(if name=="get_file"{3500}else{2500}) {
                    let len=match ch {'"'|'\\'=>2,c if c.is_control()=>6,c=>c.len_utf8()};
                    if size+len>5500 {break;}
                    size+=len;content.push(ch);
                }
                let end=offset.saturating_add(content.chars().count());
                json!({"path":v["path"],"sha":v["sha"],"content":content,"offset":offset,"next_offset":if end<total{Some(end)}else{None},"truncated":end<total,"encoding":"utf-8"})
            },
            None=>json!({"path":v["path"],"sha":v["sha"],"message":"No readable UTF-8 text returned."}),
        }
    }
    else { json!({"id":v["id"],"number":v["number"],"html_url":v["html_url"],"ref":v["ref"],"sha":v["object"]["sha"],"draft":v["draft"],"tag_name":v["tag_name"]}) };
    let mut text=summary.to_string().replace(&c.access,"[credential removed]");
    if let Some(refresh)=&c.refresh { text=text.replace(refresh,"[credential removed]"); }
    if text.len()>7500 { return json!({"message":"GitHub output exceeded the safe response limit. Use a smaller query or page."}).to_string(); } text
}
#[tauri::command]
pub async fn github_oauth_call(request_id: String, name: String, arguments: Value, schema: Value, local_only: bool,
    state: State<'_, GithubAuth>, registry: State<'_, StreamRegistry>) -> Result<String, String> {
    allowed(local_only)?;
    let tool=catalog().into_iter().find(|t|t.name==name).ok_or("GitHub tool is not permitted.")?;
    validate(&tool,&arguments,&schema)?;
    let (method,u,body)=route(&name,&arguments)?;
    let flag=Arc::new(AtomicBool::new(false));
    registry.register(&request_id,flag.clone());
    let action=async {
        let _guard=state.inner().flow.lock().await;
        let http=client()?;
        let c=current(&http).await?;
        if flag.load(Ordering::Relaxed) { return Err("GitHub call cancelled.".into()); }
        // Never create a tag accidentally when publishing a release.
        if name == "create_release" {
            let owner=arguments["owner"].as_str().unwrap_or("");
            let repo=arguments["repo"].as_str().unwrap_or("");
            let tag=arguments["tag"].as_str().unwrap_or("");
            let tag_url=url(&["repos",owner,repo,"git","ref",&format!("tags/{tag}")])?;
            rest(&http,&c,Method::GET,tag_url,None).await?;
        }
        let v=rest(&http,&c,method,u,body).await?;
        Ok(output(&name,v,&c,&arguments))
    };
    let result=match select(Box::pin(action),Box::pin(cancelled(&flag))).await {
        Either::Left((r,_))=>r,
        Either::Right(_)=>Err("GitHub call cancelled. Check GitHub before retrying a write.".into()),
    };
    registry.remove(&request_id);
    result
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn routes_are_fixed_and_writes_explicit() {
        assert!(route("create_repository",&json!({"name":"test","private":true})).is_ok());
        assert!(route("get_repository",&json!({"owner":"evil.com/..","repo":"test"})).is_err());
        assert!(route("write_file",&json!({"owner":"me","repo":"test","branch":"main","path":"../x"})).is_err());
        assert!(route("write_file",&json!({"owner":"me","repo":"test","branch":"main","path":".github/workflows/x.yml"})).is_err());
        let (_, tree, _)=route("repo_tree",&json!({"owner":"me","repo":"test","ref":"main"})).unwrap();
        assert_eq!(tree.as_str(),"https://api.github.com/repos/me/test/git/trees/main?recursive=1");
        assert!(route("read_file_chunk",&json!({"owner":"me","repo":"test","branch":"main","path":"../x"})).is_err());
        let credential=Credential{client_id:"x".into(),access:"fake-token".into(),refresh:None,expires:0};
        let file=json!({"path":"src/App.tsx","sha":"abc","content":encode(&"a".repeat(3000))});
        let first:Value=serde_json::from_str(&output("read_file_chunk",file.clone(),&credential,&json!({"offset":0}))).unwrap();
        assert_eq!(first["next_offset"],2500);
        let last:Value=serde_json::from_str(&output("read_file_chunk",file,&credential,&json!({"offset":2500}))).unwrap();
        assert_eq!(last["content"].as_str().unwrap().len(),500);
        assert!(last["next_offset"].is_null());
        let tree= json!({"tree":[{"path":"src/App.tsx","type":"blob"},{"path":"README.md","type":"blob"}],"truncated":false});
        let page:Value=serde_json::from_str(&output("repo_tree",tree,&credential,&json!({"ref":"main","offset":1}))).unwrap();
        assert_eq!(page["paths"][0]["path"],"README.md");
        assert!(page["next_offset"].is_null());
        assert!(route("delete_repository",&json!({"owner":"me","repo":"test"})).is_err());
        assert_eq!(encode("hello"),"aGVsbG8=");
        assert_eq!(encode("\u{e9}"),"w6k=");
        assert_eq!(decode_text("w6k=\n"),Some("\u{e9}".into()));
        let t=catalog().into_iter().find(|t|t.name=="create_repository").unwrap();
        assert!(validate(&t,&json!({"name":"test"}),&t.schema).is_err());
        assert!(validate(&t,&json!({"name":"test","private":true}),&t.schema).is_ok());
    }
}

