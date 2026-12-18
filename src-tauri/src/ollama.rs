//! Talks to a local Ollama server. All HTTP runs here (not in the webview) so
//! there are no CORS problems, and streaming can be cancelled.

use futures_util::future::{select, Either};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tauri::State;

#[derive(Default)]
struct StreamState {
    active: HashMap<String, Arc<AtomicBool>>,
    // The cancel IPC command can arrive before its chat command. Keep recent
    // unregistered cancellations briefly, bounded even for stale request IDs.
    pending: HashMap<String, Instant>,
}

#[derive(Default)]
pub struct StreamRegistry(Mutex<StreamState>);

impl StreamRegistry {
    pub fn register(&self, id: &str, flag: Arc<AtomicBool>) {
        let mut state = self.0.lock().unwrap();
        state.pending.retain(|_, time| time.elapsed() < Duration::from_secs(30));
        if state.pending.remove(id).is_some() {
            flag.store(true, Ordering::Relaxed);
        }
        state.active.insert(id.to_string(), flag);
    }

    pub fn remove(&self, id: &str) {
        let mut state = self.0.lock().unwrap();
        state.active.remove(id);
        state.pending.remove(id);
    }

    fn cancel(&self, id: String) {
        let mut state = self.0.lock().unwrap();
        if let Some(flag) = state.active.get(&id) {
            flag.store(true, Ordering::Relaxed);
            return;
        }
        state.pending.retain(|_, time| time.elapsed() < Duration::from_secs(30));
        if state.pending.len() >= 256 && !state.pending.contains_key(&id) {
            if let Some(oldest) = state.pending.iter().min_by_key(|(_, time)| **time).map(|(id, _)| (*id).clone()) {
                state.pending.remove(&oldest);
            }
        }
        state.pending.insert(id, Instant::now());
    }
}

#[cfg(test)]
mod stream_registry_tests {
    use super::*;

    #[test]
    fn early_cancel_is_delivered_on_registration() {
        let registry = StreamRegistry::default();
        registry.cancel("early".into());
        let flag = Arc::new(AtomicBool::new(false));
        registry.register("early", flag.clone());
        assert!(flag.load(Ordering::Relaxed));
        registry.remove("early");
        assert!(registry.0.lock().unwrap().pending.is_empty());
    }

    #[test]
    fn cancellation_only_affects_matching_active_request() {
        let registry = StreamRegistry::default();
        let a = Arc::new(AtomicBool::new(false));
        let b = Arc::new(AtomicBool::new(false));
        registry.register("a", a.clone());
        registry.register("b", b.clone());
        registry.cancel("a".into());
        assert!(a.load(Ordering::Relaxed));
        assert!(!b.load(Ordering::Relaxed));
    }

    #[test]
    fn stale_cancellations_are_bounded_and_expire() {
        let registry = StreamRegistry::default();
        for n in 0..300 { registry.cancel(n.to_string()); }
        assert_eq!(registry.0.lock().unwrap().pending.len(), 256);
        registry.0.lock().unwrap().pending.insert("expired".into(), Instant::now() - Duration::from_secs(31));
        let flag = Arc::new(AtomicBool::new(false));
        registry.register("expired", flag.clone());
        assert!(!flag.load(Ordering::Relaxed));
    }
}

fn client(timeout: Option<Duration>) -> Result<reqwest::Client, String> {
    let mut b = reqwest::Client::builder().no_proxy().redirect(crate::provider_core::inference_redirect_policy());
    if let Some(t) = timeout {
        b = b.timeout(t);
    }
    b.build().map_err(|e| e.to_string())
}

fn base(url: &str) -> String {
    url.trim().trim_end_matches('/').to_string()
}

#[derive(Serialize)]
pub struct OllamaStatus {
    ok: bool,
    version: Option<String>,
    error: Option<String>,
}

#[tauri::command]
pub async fn ollama_status(base_url: String) -> OllamaStatus {
    let c = match client(Some(Duration::from_secs(3))) {
        Ok(c) => c,
        Err(e) => return OllamaStatus { ok: false, version: None, error: Some(e) },
    };
    match c.get(format!("{}/api/version", base(&base_url))).send().await {
        Ok(r) if r.status().is_success() => {
            let v: serde_json::Value = r.json().await.unwrap_or_default();
            OllamaStatus {
                ok: true,
                version: v.get("version").and_then(|x| x.as_str()).map(String::from),
                error: None,
            }
        }
        Ok(r) => OllamaStatus { ok: false, version: None, error: Some(format!("HTTP {}", r.status())) },
        Err(e) => OllamaStatus { ok: false, version: None, error: Some(e.to_string()) },
    }
}

#[derive(Serialize, Deserialize, Clone)]
pub struct ModelInfo {
    name: String,
    size: u64,
    parameter_size: Option<String>,
    family: Option<String>,
    quantization: Option<String>,
    capabilities: Vec<String>,
    thinking_values: Option<Vec<serde_json::Value>>,
    context_length: Option<u64>,
}

#[tauri::command]
pub async fn ollama_models(base_url: String) -> Result<Vec<ModelInfo>, String> {
    let c = client(Some(Duration::from_secs(10)))?;
    let v: serde_json::Value = c
        .get(format!("{}/api/tags", base(&base_url)))
        .send()
        .await
        .map_err(|e| format!("Could not reach Ollama: {e}"))?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    let mut out = vec![];
    if let Some(models) = v.get("models").and_then(|m| m.as_array()) {
        for m in models {
            let details = m.get("details");
            out.push(ModelInfo {
                name: m.get("name").and_then(|x| x.as_str()).unwrap_or_default().to_string(),
                size: m.get("size").and_then(|x| x.as_u64()).unwrap_or(0),
                parameter_size: details
                    .and_then(|d| d.get("parameter_size"))
                    .and_then(|x| x.as_str())
                    .map(String::from),
                family: details.and_then(|d| d.get("family")).and_then(|x| x.as_str()).map(String::from),
                quantization: details
                    .and_then(|d| d.get("quantization_level"))
                    .and_then(|x| x.as_str())
                    .map(String::from),
                capabilities: vec![],
                thinking_values: None,
                context_length: None,
            });
        }
    }
    // Ask Ollama what each model can do (vision, thinking, tools) and its max context.
    let base_url = base(&base_url);
    let shows = futures_util::future::join_all(out.iter().map(|m| {
        let c = c.clone();
        let url = format!("{base_url}/api/show");
        let name = m.name.clone();
        async move {
            let r = c.post(url).json(&serde_json::json!({ "model": name })).send().await.ok()?;
            r.json::<serde_json::Value>().await.ok()
        }
    }))
    .await;
    for (m, show) in out.iter_mut().zip(shows) {
        let Some(show) = show else { continue };
        if let Some(caps) = show.get("capabilities").and_then(|c| c.as_array()) {
            m.capabilities = caps.iter().filter_map(|x| x.as_str().map(String::from)).collect();
        }
        m.thinking_values = show.get("thinking").and_then(|t| t.get("values")).and_then(|v| v.as_array()).map(|a| a.iter().filter(|v| v.is_boolean() || v.is_string()).cloned().collect());
        if let Some(info) = show.get("model_info").and_then(|i| i.as_object()) {
            m.context_length = info
                .iter()
                .find(|(k, _)| k.ends_with(".context_length"))
                .and_then(|(_, v)| v.as_u64());
        }
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

#[derive(Deserialize, Serialize, Clone)]
pub struct ChatMessage {
    role: String,
    content: String,
    /// base64 pictures for models that can see
    #[serde(default, skip_serializing_if = "Option::is_none")]
    images: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    tool_calls: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    tool_name: Option<String>,
}

#[derive(Deserialize)]
pub struct ChatRequest {
    request_id: String,
    base_url: String,
    model: String,
    messages: Vec<ChatMessage>,
    temperature: Option<f64>,
    num_ctx: Option<u64>,
    think: Option<serde_json::Value>,
    tools: Option<serde_json::Value>,
}

pub use crate::provider_core::StreamEvent;

#[tauri::command]
pub async fn ollama_chat(
    req: ChatRequest,
    on_event: Channel<StreamEvent>,
    registry: State<'_, StreamRegistry>,
) -> Result<(), String> {
    let cancel = Arc::new(AtomicBool::new(false));
    registry.register(&req.request_id, cancel.clone());
    // Also interrupt the HTTP request while the model is loading or the server is silent.
    let result = if cancel.load(Ordering::Relaxed) {
        let _ = on_event.send(StreamEvent::Cancelled);
        Ok(())
    } else {
        match select(
            Box::pin(run_chat(&req, &on_event, &cancel)),
            Box::pin(crate::provider_core::cancelled(&cancel)),
        ).await {
            Either::Left((result, _)) => result,
            Either::Right(_) => {
                let _ = on_event.send(StreamEvent::Cancelled);
                Ok(())
            }
        }
    };
    registry.remove(&req.request_id);
    if let Err(message) = result {
        let _ = on_event.send(StreamEvent::Error { message });
    }
    Ok(())
}

async fn run_chat(req: &ChatRequest, on_event: &Channel<StreamEvent>, cancel: &AtomicBool) -> Result<(), String> {
    let mut options = serde_json::Map::new();
    if let Some(t) = req.temperature {
        options.insert("temperature".into(), t.into());
    }
    if let Some(n) = req.num_ctx {
        options.insert("num_ctx".into(), n.into());
    }
    let mut body = serde_json::json!({
        "model": req.model,
        "messages": req.messages,
        "stream": true,
        "options": options,
    });
    if let Some(tools) = &req.tools { body["tools"] = tools.clone(); }
    if let Some(think) = &req.think {
        if think.is_boolean() || think.is_string() { body["think"] = think.clone(); }
    }
    let c = client(None)?;
    let resp = c
        .post(format!("{}/api/chat", base(&req.base_url)))
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Could not reach Ollama. Is it running? ({e})"))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        let msg = serde_json::from_str::<serde_json::Value>(&text)
            .ok()
            .and_then(|v| v.get("error").and_then(|e| e.as_str()).map(String::from))
            .unwrap_or(text);
        return Err(format!("Ollama error ({status}): {msg}"));
    }
    let mut stream = resp.bytes_stream();
    let mut buf: Vec<u8> = Vec::new();
    while let Some(chunk) = stream.next().await {
        if cancel.load(Ordering::Relaxed) {
            let _ = on_event.send(StreamEvent::Cancelled);
            return Ok(());
        }
        let chunk = chunk.map_err(|e| e.to_string())?;
        buf.extend_from_slice(&chunk);
        while let Some(pos) = buf.iter().position(|&b| b == b'\n') {
            let line: Vec<u8> = buf.drain(..=pos).collect();
            let line = String::from_utf8_lossy(&line);
            let line = line.trim();
            if line.is_empty() {
                continue;
            }
            let v: serde_json::Value = match serde_json::from_str(line) {
                Ok(v) => v,
                Err(_) => continue,
            };
            if let Some(err) = v.get("error").and_then(|e| e.as_str()) {
                return Err(err.to_string());
            }
            if let Some(msg) = v.get("message") {
                if req.tools.is_some() {
                    if let Some(calls) = msg.get("tool_calls").and_then(|v| v.as_array()).filter(|v| !v.is_empty()) {
                        let _ = on_event.send(StreamEvent::ToolCalls { format: "ollama".into(), calls: calls.clone() });
                    }
                }
                if let Some(t) = msg.get("thinking").and_then(|x| x.as_str()) {
                    if !t.is_empty() {
                        let _ = on_event.send(StreamEvent::Thinking { text: t.to_string() });
                    }
                }
                if let Some(t) = msg.get("content").and_then(|x| x.as_str()) {
                    if !t.is_empty() {
                        let _ = on_event.send(StreamEvent::Token { text: t.to_string() });
                    }
                }
            }
            if v.get("done").and_then(|d| d.as_bool()) == Some(true) {
                let n = |k: &str| v.get(k).and_then(|x| x.as_u64());
                let _ = on_event.send(StreamEvent::Done {
                    prompt_tokens: n("prompt_eval_count"),
                    output_tokens: n("eval_count"),
                    eval_duration_ns: n("eval_duration"),
                    prompt_eval_duration_ns: n("prompt_eval_duration"),
                    load_duration_ns: n("load_duration"),
                    total_duration_ns: n("total_duration"),
                });
                return Ok(());
            }
        }
    }
    if cancel.load(Ordering::Relaxed) {
        let _ = on_event.send(StreamEvent::Cancelled);
    } else {
        return Err("The connection closed before the model finished its answer. Try again.".into());
    }
    Ok(())
}

#[tauri::command]
pub fn ollama_cancel(request_id: String, registry: State<'_, StreamRegistry>) {
    registry.cancel(request_id);
}

/// One-shot, non-streaming completion (used for chat titles).
#[tauri::command]
pub async fn ollama_generate(base_url: String, model: String, messages: Vec<ChatMessage>) -> Result<String, String> {
    let c = client(Some(Duration::from_secs(120)))?;
    let mut body = serde_json::json!({
        "model": model,
        "messages": messages,
        "stream": false,
        "think": false,
        "options": { "temperature": 0.2 }
    });
    let mut v = post_json(&c, &base_url, &body).await?;
    // Some models reject the "think" option: retry without it.
    if v.get("error").is_some() {
        body.as_object_mut().unwrap().remove("think");
        v = post_json(&c, &base_url, &body).await?;
    }
    if let Some(err) = v.get("error").and_then(|e| e.as_str()) {
        return Err(err.to_string());
    }
    Ok(v.get("message")
        .and_then(|m| m.get("content"))
        .and_then(|c| c.as_str())
        .unwrap_or_default()
        .to_string())
}

/// Turns pieces of text into number lists (embeddings) so documents can be searched by meaning.
#[tauri::command]
pub async fn ollama_embed(base_url: String, model: String, input: Vec<String>) -> Result<Vec<Vec<f32>>, String> {
    let c = client(Some(Duration::from_secs(300)))?;
    let body = serde_json::json!({ "model": model, "input": input, "truncate": true });
    let v: serde_json::Value = c
        .post(format!("{}/api/embed", base(&base_url)))
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    if let Some(err) = v.get("error").and_then(|e| e.as_str()) {
        return Err(err.to_string());
    }
    let rows = v
        .get("embeddings")
        .and_then(|e| e.as_array())
        .ok_or_else(|| "Ollama returned no embeddings".to_string())?;
    Ok(rows
        .iter()
        .map(|r| {
            r.as_array()
                .map(|a| a.iter().filter_map(|x| x.as_f64()).map(|x| x as f32).collect())
                .unwrap_or_default()
        })
        .collect())
}

async fn post_json(c: &reqwest::Client, base_url: &str, body: &serde_json::Value) -> Result<serde_json::Value, String> {
    c
        .post(format!("{}/api/chat", base(base_url)))
        .json(body)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())
}

/// Writes a text file chosen by the user in a Save dialog (chat export).
#[tauri::command]
pub fn write_text_file(path: String, contents: String) -> Result<(), String> {
    std::fs::write(path, contents).map_err(|e| e.to_string())
}

/// Writes a binary file (a PNG picture of a creation) chosen by the user in a Save dialog.
#[tauri::command]
pub fn write_binary_file(path: String, bytes: Vec<u8>) -> Result<(), String> {
    std::fs::write(path, bytes).map_err(|e| e.to_string())
}

// ---------------------------------------------------------------------------
// Installing and removing models from inside the app
// ---------------------------------------------------------------------------

#[derive(Deserialize)]
pub struct PullRequest {
    request_id: String,
    base_url: String,
    name: String,
}

#[derive(Serialize, Clone)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum PullEvent {
    Progress { status: String, total: Option<u64>, completed: Option<u64> },
    Done,
    Cancelled,
    Error { message: String },
}

#[tauri::command]
pub async fn ollama_pull(
    req: PullRequest,
    on_event: Channel<PullEvent>,
    registry: State<'_, StreamRegistry>,
) -> Result<(), String> {
    let cancel = Arc::new(AtomicBool::new(false));
    registry.register(&req.request_id, cancel.clone());
    let result = if cancel.load(Ordering::Relaxed) {
        let _ = on_event.send(PullEvent::Cancelled);
        Ok(())
    } else {
        run_pull(&req, &on_event, &cancel).await
    };
    registry.remove(&req.request_id);
    if let Err(message) = result {
        let _ = on_event.send(PullEvent::Error { message });
    }
    Ok(())
}

async fn run_pull(req: &PullRequest, on_event: &Channel<PullEvent>, cancel: &AtomicBool) -> Result<(), String> {
    let c = client(None)?;
    let resp = c
        .post(format!("{}/api/pull", base(&req.base_url)))
        .json(&serde_json::json!({ "model": req.name, "stream": true }))
        .send()
        .await
        .map_err(|e| format!("Could not reach Ollama. Is it running? ({e})"))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        let msg = serde_json::from_str::<serde_json::Value>(&text)
            .ok()
            .and_then(|v| v.get("error").and_then(|e| e.as_str()).map(String::from))
            .unwrap_or(text);
        return Err(format!("Ollama error ({status}): {msg}"));
    }
    let mut stream = resp.bytes_stream();
    let mut buf: Vec<u8> = Vec::new();
    while let Some(chunk) = stream.next().await {
        if cancel.load(Ordering::Relaxed) {
            let _ = on_event.send(PullEvent::Cancelled);
            return Ok(());
        }
        buf.extend_from_slice(&chunk.map_err(|e| e.to_string())?);
        while let Some(pos) = buf.iter().position(|&b| b == b'\n') {
            let line: Vec<u8> = buf.drain(..=pos).collect();
            let line = String::from_utf8_lossy(&line);
            let line = line.trim();
            if line.is_empty() {
                continue;
            }
            let Ok(v) = serde_json::from_str::<serde_json::Value>(line) else { continue };
            if let Some(err) = v.get("error").and_then(|e| e.as_str()) {
                return Err(err.to_string());
            }
            let status = v.get("status").and_then(|s| s.as_str()).unwrap_or("").to_string();
            if status == "success" {
                let _ = on_event.send(PullEvent::Done);
                return Ok(());
            }
            let _ = on_event.send(PullEvent::Progress {
                status,
                total: v.get("total").and_then(|x| x.as_u64()),
                completed: v.get("completed").and_then(|x| x.as_u64()),
            });
        }
    }
    if cancel.load(Ordering::Relaxed) {
        let _ = on_event.send(PullEvent::Cancelled);
    } else {
        let _ = on_event.send(PullEvent::Done);
    }
    Ok(())
}

#[tauri::command]
pub async fn ollama_delete(base_url: String, name: String) -> Result<(), String> {
    let c = client(Some(Duration::from_secs(60)))?;
    let resp = c
        .delete(format!("{}/api/delete", base(&base_url)))
        .json(&serde_json::json!({ "model": name }))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if resp.status().is_success() {
        Ok(())
    } else {
        Err(format!("Ollama could not remove {name} ({})", resp.status()))
    }
}

/// Installed memory (RAM) in GB, used to tell which models will run well. None if unknown.
#[tauri::command]
pub fn system_ram_gb() -> Option<f64> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let out = std::process::Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", "(Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory"])
            .creation_flags(0x0800_0000)
            .output()
            .ok()?;
        let bytes: f64 = String::from_utf8_lossy(&out.stdout).trim().parse().ok()?;
        return Some((bytes / 1_073_741_824.0 * 10.0).round() / 10.0);
    }
    #[cfg(not(windows))]
    {
        let s = std::fs::read_to_string("/proc/meminfo").ok()?;
        let kb: f64 = s.lines().find(|l| l.starts_with("MemTotal"))?.split_whitespace().nth(1)?.parse().ok()?;
        Some((kb / 1_048_576.0 * 10.0).round() / 10.0)
    }
}
