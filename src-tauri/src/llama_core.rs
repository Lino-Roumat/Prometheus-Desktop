//! llama.cpp's `llama-server` as a first-class engine: finding it, asking what it has loaded, and
//! building the command line Prometheus uses when it starts the server itself.
//!
//! No Tauri code here on purpose, so it can be tested on its own against a mock server.

use crate::provider_core::{guess_caps, CloudModel};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::Path;
use std::time::Duration;

/// The ports llama-server is usually found on: 8080 (the long-time default, used in most guides),
/// 8081 (a common second choice) and 9931 (the default of newer llama.cpp builds).
pub const COMMON_PORTS: &[u16] = &[8080, 8081, 9931];

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Probe {
    /// "ok" (ready), "loading" (the model is still being loaded) or "down" (nothing answered)
    pub state: String,
    /// the address to use for chats, always ending in /v1
    pub base_url: String,
    pub models: Vec<CloudModel>,
    /// the context size the server was started with (tokens), when it says
    pub ctx: Option<u64>,
    pub vision: bool,
    pub model_path: Option<String>,
    pub build: Option<String>,
    /// true when the server says it is llama.cpp (owned_by "llamacpp", or it has /props)
    pub is_llamacpp: bool,
    /// true when the server runs several models and loads them on demand ("router" mode)
    pub router: bool,
    pub error: Option<String>,
}

/// "http://127.0.0.1:8080/v1/" -> "http://127.0.0.1:8080"
pub fn root_of(url: &str) -> String {
    let u = url.trim().trim_end_matches('/');
    u.strip_suffix("/v1").unwrap_or(u).to_string()
}

fn client(timeout: Duration) -> Result<reqwest::Client, String> {
    // A server on this PC: never go through a proxy.
    reqwest::Client::builder().no_proxy().connect_timeout(Duration::from_secs(2)).timeout(timeout).build().map_err(|e| e.to_string())
}

async fn get_json(c: &reqwest::Client, url: String) -> Result<(u16, Option<Value>), String> {
    let r = c.get(url).send().await.map_err(|e| e.to_string())?;
    let status = r.status().as_u16();
    let text = r.text().await.unwrap_or_default();
    Ok((status, serde_json::from_str(&text).ok()))
}

fn down(base_url: String, error: String) -> Probe {
    Probe { state: "down".into(), base_url, models: vec![], ctx: None, vision: false, model_path: None, build: None, is_llamacpp: false, router: false, error: Some(error) }
}

/// Reads llama-server's model list (`/v1/models`, or the router's `/models`). Works for a single model
/// (`-m file.gguf`) and for router mode (several models, each with a status).
pub fn parse_llama_models(v: &Value) -> (Vec<CloudModel>, bool, bool) {
    let list = v.get("data").and_then(|d| d.as_array()).cloned().unwrap_or_default();
    let mut out = vec![];
    let mut is_llama = false;
    let mut router = false;
    for m in list {
        let Some(id) = m.get("id").and_then(|x| x.as_str()) else { continue };
        if m.get("owned_by").and_then(|x| x.as_str()) == Some("llamacpp") {
            is_llama = true;
        }
        if m.get("status").is_some() {
            router = true;
            is_llama = true;
        }
        let arch = m.get("architecture");
        // a model that only speaks (text to speech) or decides is not a chat model
        if let Some(outm) = arch.and_then(|a| a.get("output_modalities")).and_then(|x| x.as_array()) {
            if !outm.is_empty() && !outm.iter().any(|x| x.as_str() == Some("text")) {
                continue;
            }
        }
        let (gv, thinking) = guess_caps(id);
        let vision = match arch.and_then(|a| a.get("input_modalities")).and_then(|x| x.as_array()) {
            Some(inp) => inp.iter().any(|x| x.as_str() == Some("image")),
            None => gv,
        };
        let context_length = m.get("meta").and_then(|x| x.get("n_ctx_train")).and_then(|x| x.as_u64());
        out.push(CloudModel { id: id.to_string(), name: id.to_string(), vision, thinking, reasoning_effort: false, reasoning_levels: None, context_length });
    }
    (out, is_llama, router)
}

/// Asks a llama-server at `base_url` whether it is ready and what it runs.
pub async fn probe(base_url: &str) -> Probe {
    let root = root_of(base_url);
    let api = format!("{root}/v1");
    let c = match client(Duration::from_secs(4)) {
        Ok(c) => c,
        Err(e) => return down(api, e),
    };
    // 1. /health: 200 ready, 503 still loading the model
    let health = match get_json(&c, format!("{root}/health")).await {
        Ok(h) => h,
        Err(_) => return down(api.clone(), format!("Nothing answered at {root}.")),
    };
    if health.0 == 503 {
        return Probe { state: "loading".into(), base_url: api, models: vec![], ctx: None, vision: false, model_path: None, build: None, is_llamacpp: true, router: false, error: None };
    }
    // 2. the model list
    let (mut models, mut is_llama, mut router) = (vec![], false, false);
    match get_json(&c, format!("{api}/models")).await {
        Ok((200, Some(v))) => {
            (models, is_llama, router) = parse_llama_models(&v);
        }
        Ok((s, _)) if health.0 != 200 => return down(api, format!("The address answered, but not like llama-server (HTTP {s}).")),
        Ok(_) => {}
        Err(e) => return down(api, e),
    }
    // 3. /props: context size, pictures, the model file. Not available for a router without a model name.
    let mut p = Probe { state: "ok".into(), base_url: api, models: vec![], ctx: None, vision: false, model_path: None, build: None, is_llamacpp: is_llama, router, error: None };
    if !router {
        if let Ok((200, Some(v))) = get_json(&c, format!("{root}/props")).await {
            p.is_llamacpp = true;
            p.ctx = v.get("default_generation_settings").and_then(|g| g.get("n_ctx")).and_then(|x| x.as_u64()).filter(|n| *n > 0);
            p.vision = v.get("modalities").and_then(|m| m.get("vision")).and_then(|x| x.as_bool()).unwrap_or(false);
            p.model_path = v.get("model_path").and_then(|x| x.as_str()).map(String::from);
            p.build = v.get("build_info").and_then(|x| x.as_str()).map(String::from);
            let template = v.get("chat_template").and_then(|x| x.as_str()).unwrap_or("");
            let thinks = template.contains("<think>") || template.contains("reasoning_content") || template.contains("enable_thinking");
            let mut levels = v.get("chat_template_caps").and_then(|c| c.get("reasoning_effort_levels")).and_then(|a| a.as_array()).map(|a| a.iter().filter_map(|x| x.as_str()).filter(|x| matches!(*x, "none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max")).map(String::from).collect::<Vec<_>>());
            // Older templates can offer an explicit thinking toggle even without effort levels.
            if template.contains("enable_thinking") && levels.as_ref().map_or(true, Vec::is_empty) {
                levels = Some(vec!["off".into(), "on".into()]);
            }
            for m in models.iter_mut() {
                m.reasoning_levels = levels.clone();
                m.vision = m.vision || p.vision;
                m.thinking = m.thinking || thinks;
                if p.ctx.is_some() {
                    m.context_length = p.ctx;
                }
            }
        }
    }
    p.models = models;
    p
}

/// Looks for a running llama-server on this PC.
pub async fn detect(ports: &[u16]) -> Vec<Probe> {
    let probes = ports.iter().map(|port| {
        let url = format!("http://127.0.0.1:{port}/v1");
        async move { probe(&url).await }
    });
    futures_util::future::join_all(probes).await.into_iter().filter(|p| p.state != "down" && (p.is_llamacpp || !p.models.is_empty())).collect()
}

// ---------------------------------------------------------------------------
// Starting llama-server
// ---------------------------------------------------------------------------

#[derive(Deserialize, Clone, Debug)]
pub struct StartConfig {
    pub server_path: String,
    pub model_path: String,
    #[serde(default)]
    pub mmproj_path: Option<String>,
    pub port: u16,
    /// 0 = the model's own default
    #[serde(default)]
    pub ctx_size: u32,
    /// "auto", "all", or a number of layers ("0" = CPU only)
    #[serde(default)]
    pub gpu_layers: String,
}

/// Only llama.cpp's own server program may be started, nothing else.
pub fn check_server_path(p: &str) -> Result<(), String> {
    let path = Path::new(p);
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("").to_lowercase();
    if name != "llama-server.exe" && name != "llama-server" {
        return Err("Pick the file called llama-server.exe from the llama.cpp folder.".into());
    }
    if !path.is_file() {
        return Err(format!("{p} was not found. It may have been moved or deleted."));
    }
    Ok(())
}

pub fn check_model_path(p: &str) -> Result<(), String> {
    let path = Path::new(p);
    if !p.to_lowercase().ends_with(".gguf") {
        return Err("Pick a model file that ends in .gguf.".into());
    }
    if !path.is_file() {
        return Err(format!("The model file {p} was not found."));
    }
    Ok(())
}

/// The name the model gets in the API: its file name without folders or .gguf.
pub fn alias_for(model_path: &str) -> String {
    let n = model_path.rsplit(['/', '\\']).next().unwrap_or(model_path);
    let n = if n.to_lowercase().ends_with(".gguf") { &n[..n.len() - 5] } else { n };
    n.to_string()
}

/// The command line arguments, each one separate (no shell is involved, so paths with spaces are safe).
pub fn build_args(c: &StartConfig) -> Result<Vec<String>, String> {
    if c.port < 1024 {
        return Err("Use a port number of 1024 or more (8080 is usual).".into());
    }
    let mut a: Vec<String> = vec![
        "-m".into(),
        c.model_path.clone(),
        "--alias".into(),
        alias_for(&c.model_path),
        // only this PC can reach the server
        "--host".into(),
        "127.0.0.1".into(),
        "--port".into(),
        c.port.to_string(),
    ];
    if c.ctx_size > 0 {
        a.push("-c".into());
        a.push(c.ctx_size.to_string());
    }
    let g = c.gpu_layers.trim().to_lowercase();
    match g.as_str() {
        "" | "auto" => {}
        "all" => {
            a.push("-ngl".into());
            a.push("999".into());
        }
        n => {
            let v: u32 = n.parse().map_err(|_| "GPU layers must be Auto, All, or a number.".to_string())?;
            a.push("-ngl".into());
            a.push(v.to_string());
        }
    }
    if let Some(mm) = c.mmproj_path.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        a.push("--mmproj".into());
        a.push(mm.to_string());
    }
    Ok(a)
}

// ---------------------------------------------------------------------------
// Model files
// ---------------------------------------------------------------------------

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct GgufFile {
    pub path: String,
    pub name: String,
    pub size: u64,
    /// a picture helper (mmproj) found next to the model, to pass with --mmproj
    pub mmproj: Option<String>,
}

/// Lists the .gguf models in a folder and its sub-folders (two levels). Picture helpers (mmproj-*.gguf) are not
/// listed as models; they are paired with the models in the same folder. Only the first part of a split model is listed.
pub fn list_gguf(dir: &str) -> Result<Vec<GgufFile>, String> {
    let root = Path::new(dir);
    if !root.is_dir() {
        return Err(format!("The folder {dir} was not found."));
    }
    let mut out = vec![];
    walk(root, 0, &mut out);
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(out)
}

fn walk(dir: &Path, depth: u8, out: &mut Vec<GgufFile>) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    let mut files = vec![];
    let mut subdirs = vec![];
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() {
            subdirs.push(p);
        } else if p.extension().and_then(|x| x.to_str()).map(|x| x.eq_ignore_ascii_case("gguf")).unwrap_or(false) {
            files.push(p);
        }
    }
    let is_mm = |p: &Path| p.file_name().and_then(|n| n.to_str()).map(|n| n.to_lowercase().contains("mmproj")).unwrap_or(false);
    let mmproj = files.iter().find(|p| is_mm(p)).map(|p| p.to_string_lossy().to_string());
    for p in &files {
        if is_mm(p) {
            continue;
        }
        let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
        let lower = name.to_lowercase();
        // split models: model-00001-of-00003.gguf; only the first part is started
        if let Some(i) = lower.find("-of-") {
            if i >= 5 && &lower[i - 5..i] != "00001" {
                continue;
            }
        }
        let size = std::fs::metadata(p).map(|m| m.len()).unwrap_or(0);
        out.push(GgufFile { path: p.to_string_lossy().to_string(), name, size, mmproj: mmproj.clone() });
    }
    if depth < 2 {
        for d in subdirs {
            walk(&d, depth + 1, out);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    /// A tiny llama-server: answers each path with a canned (status, body).
    async fn mock(routes: Vec<(&'static str, u16, String)>) -> String {
        let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = l.local_addr().unwrap();
        tokio::spawn(async move {
            loop {
                let (mut sock, _) = l.accept().await.unwrap();
                let mut tmp = [0u8; 4096];
                let n = sock.read(&mut tmp).await.unwrap_or(0);
                let req = String::from_utf8_lossy(&tmp[..n]).to_string();
                let path = req.split_whitespace().nth(1).unwrap_or("/").to_string();
                let (status, body) = routes.iter().find(|r| r.0 == path).map(|r| (r.1, r.2.clone())).unwrap_or((404, "{\"error\":\"nf\"}".into()));
                let head = format!("HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
                let _ = sock.write_all(head.as_bytes()).await;
                let _ = sock.write_all(body.as_bytes()).await;
                let _ = sock.shutdown().await;
            }
        });
        format!("http://{addr}/v1")
    }

    #[tokio::test]
    async fn reads_a_ready_server_with_one_model() {
        let models = serde_json::json!({"object":"list","data":[{"id":"gemma-3-4b-it-Q4_K_M","object":"model","owned_by":"llamacpp","meta":{"n_ctx_train":131072}}]});
        let props = serde_json::json!({"default_generation_settings":{"n_ctx":8192},"model_path":"C:\\models\\gemma-3-4b-it-Q4_K_M.gguf","modalities":{"vision":true},"build_info":"b6000-abc","chat_template":"..."});
        let url = mock(vec![("/health", 200, "{\"status\":\"ok\"}".into()), ("/v1/models", 200, models.to_string()), ("/props", 200, props.to_string())]).await;
        let p = probe(&url).await;
        assert_eq!(p.state, "ok");
        assert!(p.is_llamacpp && !p.router);
        assert_eq!(p.ctx, Some(8192));
        assert!(p.vision);
        assert_eq!(p.models.len(), 1);
        assert_eq!(p.models[0].context_length, Some(8192));
        assert!(p.models[0].vision);
        assert_eq!(p.build.as_deref(), Some("b6000-abc"));
        assert!(p.base_url.ends_with("/v1"));
    }

    #[tokio::test]
    async fn says_loading_while_the_model_loads() {
        let url = mock(vec![("/health", 503, "{\"error\":{\"code\":503,\"message\":\"Loading model\"}}".into())]).await;
        assert_eq!(probe(&url).await.state, "loading");
    }

    #[tokio::test]
    async fn says_down_when_nothing_answers() {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        drop(l);
        let p = probe(&format!("http://127.0.0.1:{port}/v1")).await;
        assert_eq!(p.state, "down");
        assert!(p.error.unwrap().contains("Nothing answered"));
    }

    #[tokio::test]
    async fn reads_a_router_with_several_models() {
        let models = serde_json::json!({"data":[
            {"id":"Qwen3-8B-Q4_K_M","status":{"value":"loaded"},"architecture":{"input_modalities":["text"],"output_modalities":["text"]}},
            {"id":"gemma-3-4b-it","status":{"value":"unloaded"},"architecture":{"input_modalities":["text","image"],"output_modalities":["text"]}},
            {"id":"speaker","status":{"value":"unloaded"},"architecture":{"input_modalities":["text"],"output_modalities":["audio"]}}
        ]});
        let url = mock(vec![("/health", 200, "{\"status\":\"ok\"}".into()), ("/v1/models", 200, models.to_string())]).await;
        let p = probe(&url).await;
        assert!(p.router && p.is_llamacpp);
        assert_eq!(p.models.len(), 2);
        assert!(p.models[0].thinking);
        assert!(p.models[1].vision);
    }

    #[tokio::test]
    async fn detect_finds_only_running_servers() {
        let url = mock(vec![("/health", 200, "{\"status\":\"ok\"}".into()), ("/v1/models", 200, "{\"data\":[{\"id\":\"m\",\"owned_by\":\"llamacpp\"}]}".into())]).await;
        let port: u16 = url.rsplit(':').next().unwrap().trim_end_matches("/v1").parse().unwrap();
        let free = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        let found = detect(&[free, port]).await;
        assert_eq!(found.len(), 1);
        assert!(found[0].base_url.contains(&port.to_string()));
    }

    #[test]
    fn builds_a_safe_command_line() {
        let c = StartConfig { server_path: "llama-server.exe".into(), model_path: "C:\\My Models\\Llama 3.1 8B.Q4_K_M.gguf".into(), mmproj_path: Some("C:\\My Models\\mmproj.gguf".into()), port: 8080, ctx_size: 8192, gpu_layers: "all".into() };
        let a = build_args(&c).unwrap();
        assert_eq!(a[0], "-m");
        assert_eq!(a[1], "C:\\My Models\\Llama 3.1 8B.Q4_K_M.gguf");
        assert_eq!(a[3], "Llama 3.1 8B.Q4_K_M");
        assert!(a.windows(2).any(|w| w[0] == "--host" && w[1] == "127.0.0.1"));
        assert!(a.windows(2).any(|w| w[0] == "-c" && w[1] == "8192"));
        assert!(a.windows(2).any(|w| w[0] == "-ngl" && w[1] == "999"));
        assert!(a.windows(2).any(|w| w[0] == "--mmproj"));
        let auto = build_args(&StartConfig { gpu_layers: "auto".into(), ctx_size: 0, mmproj_path: None, ..c.clone() }).unwrap();
        assert!(!auto.contains(&"-ngl".to_string()) && !auto.contains(&"-c".to_string()));
        assert!(build_args(&StartConfig { gpu_layers: "lots; rm -rf".into(), ..c.clone() }).is_err());
        assert!(build_args(&StartConfig { port: 80, ..c }).is_err());
    }

    #[test]
    fn only_llama_server_may_be_started() {
        assert!(check_server_path("C:\\Windows\\System32\\cmd.exe").unwrap_err().contains("llama-server.exe"));
        assert!(check_model_path("C:\\x\\model.bin").is_err());
    }

    #[test]
    fn lists_models_and_pairs_picture_helpers() {
        let d = std::env::temp_dir().join(format!("pm-gguf-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(d.join("gemma")).unwrap();
        std::fs::write(d.join("Qwen3-8B-Q4_K_M.gguf"), b"x").unwrap();
        std::fs::write(d.join("notes.txt"), b"x").unwrap();
        std::fs::write(d.join("gemma").join("gemma-3-4b.gguf"), b"xx").unwrap();
        std::fs::write(d.join("gemma").join("mmproj-F16.gguf"), b"x").unwrap();
        std::fs::write(d.join("big-00001-of-00002.gguf"), b"x").unwrap();
        std::fs::write(d.join("big-00002-of-00002.gguf"), b"x").unwrap();
        let l = list_gguf(d.to_str().unwrap()).unwrap();
        let names: Vec<_> = l.iter().map(|f| f.name.as_str()).collect();
        assert_eq!(names, vec!["big-00001-of-00002.gguf", "gemma-3-4b.gguf", "Qwen3-8B-Q4_K_M.gguf"]);
        assert!(l[1].mmproj.as_deref().unwrap().ends_with("mmproj-F16.gguf"));
        assert!(l[2].mmproj.is_none());
        let _ = std::fs::remove_dir_all(&d);
    }
}
