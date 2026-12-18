//! Talks to cloud (and other) model servers that speak the OpenAI "chat completions" API:
//! OpenAI, OpenRouter, Groq, Mistral, Google Gemini (its OpenAI-compatible address), and
//! anything custom such as LM Studio or a llama.cpp server.
//!
//! This file has no Tauri code on purpose, so it can be tested on its own against a mock server.
//! API keys are passed in by the caller and are never logged or put into error messages.

use futures_util::future::{select, Either};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum StreamEvent {
    Token { text: String },
    Thinking { text: String },
    ToolCalls { format: String, calls: Vec<Value> },
    Done {
        prompt_tokens: Option<u64>,
        output_tokens: Option<u64>,
        eval_duration_ns: Option<u64>,
        prompt_eval_duration_ns: Option<u64>,
        load_duration_ns: Option<u64>,
        total_duration_ns: Option<u64>,
    },
    Cancelled,
    Error { message: String },
}

#[derive(Deserialize, Serialize, Clone, Debug)]
pub struct ChatMsg {
    pub role: String,
    pub content: String,
    /// base64 pictures (no data: prefix)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub images: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_calls: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_call_id: Option<String>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct CloudModel {
    pub id: String,
    pub name: String,
    pub vision: bool,
    pub thinking: bool,
    pub reasoning_effort: bool,
    pub reasoning_levels: Option<Vec<String>>,
    pub context_length: Option<u64>,
}

pub fn base(url: &str) -> String {
    url.trim().trim_end_matches('/').to_string()
}

fn is_local(url: &str) -> bool {
    reqwest::Url::parse(url.trim()).ok().is_some_and(|url| {
        let host = url.host_str().unwrap_or_default().trim_matches(['[', ']']);
        host == "localhost" || host == "127.0.0.1" || host == "::1" || host.ends_with(".localhost")
    })
}

/// Never forward inference bodies (including private prompts and images) to a different origin.
pub(crate) fn inference_redirect_policy() -> reqwest::redirect::Policy {
    reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 10 {
            return attempt.error("Too many inference redirects");
        }
        if attempt.previous().first().is_some_and(|first| first.origin() == attempt.url().origin()) {
            attempt.follow()
        } else {
            attempt.error("The inference server redirected to a different origin")
        }
    })
}

fn redact_key(message: String, key: Option<&str>) -> String {
    match key.map(str::trim).filter(|k| !k.is_empty()) {
        Some(key) => message.replace(key, "[redacted]"),
        None => message,
    }
}

fn client_for(url: &str, timeout: Option<Duration>) -> Result<reqwest::Client, String> {
    // Cloud providers are on the internet, so this follows the system proxy settings, except for servers on
    // this PC (llama.cpp, LM Studio) which a proxy must never see.
    let mut b = reqwest::Client::builder().connect_timeout(Duration::from_secs(20)).redirect(inference_redirect_policy());
    if is_local(url) {
        b = b.no_proxy();
    }
    if let Some(t) = timeout {
        b = b.timeout(t);
    }
    b.build().map_err(|e| e.to_string())
}

/// A request builder with the key and the headers each provider likes.
fn with_auth(rb: reqwest::RequestBuilder, kind: &str, key: Option<&str>) -> reqwest::RequestBuilder {
    let mut rb = rb;
    if let Some(k) = key.map(str::trim).filter(|k| !k.is_empty()) {
        rb = rb.bearer_auth(k);
    }
    if kind == "openrouter" {
        rb = rb.header("X-Title", "Prometheus").header("HTTP-Referer", "https://github.com/lino-roumat/camelai-desktop");
    }
    rb
}

/// Turns an error reply into a short sentence a person can act on. Never includes the key.
pub fn describe_error(status: u16, body: &str, provider: &str) -> String {
    let detail = serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|v| {
            let e = v.get("error").cloned().or_else(|| v.get(0).and_then(|x| x.get("error")).cloned())?;
            e.get("message").and_then(|m| m.as_str()).map(String::from).or_else(|| e.as_str().map(String::from))
        })
        .unwrap_or_else(|| body.chars().take(300).collect());
    let lead = match status {
        401 | 403 => format!("{provider} did not accept the API key ({status}). Check the key in Settings > Models."),
        402 => format!("{provider} says the account is out of credit ({status})."),
        404 => format!("{provider} could not find that model or address ({status})."),
        429 => format!("{provider} is limiting requests or the account has no quota left ({status})."),
        s if s >= 500 => format!("{provider} had a problem on its side ({status})."),
        s => format!("{provider} returned an error ({s})."),
    };
    if detail.trim().is_empty() { lead } else { format!("{lead} {}", detail.trim()) }
}

// ---------------------------------------------------------------------------
// Model lists
// ---------------------------------------------------------------------------

const NOT_CHAT: &[&str] = &[
    "embed", "whisper", "tts", "dall-e", "moderation", "davinci", "babbage", "transcribe", "realtime", "gpt-image",
    "imagen", "veo", "aqa", "rerank", "stable-diffusion", "-audio-", "speech", "guard",
];

pub fn guess_caps(id: &str) -> (bool, bool) {
    let l = id.to_lowercase();
    let vision = ["gpt-4o", "gpt-4.1", "gpt-4-turbo", "gpt-5", "o3", "o4", "gemini", "claude", "pixtral", "llava", "vision", "-vl", "vl-", "llama-3.2-11b", "llama-3.2-90b", "llama-4", "gemma-3", "mistral-medium", "mistral-large", "mistral-small", "grok-4", "qwen2.5-vl"]
        .iter()
        .any(|p| l.contains(p));
    let thinking = ["o1", "o3", "o4", "gpt-5", "deepseek-r1", "reasoner", "qwq", "thinking", "gemini-2.5", "gemini-3", "gpt-oss", "magistral", "qwen3", "-r1", "claude-3-7", "claude-sonnet-4", "claude-opus-4", "grok-3-mini", "grok-4"]
        .iter()
        .any(|p| l.contains(p));
    (vision, thinking)
}

pub fn parse_models(kind: &str, v: &Value) -> Vec<CloudModel> {
    let list = v.get("data").or_else(|| v.get("models")).and_then(|d| d.as_array()).cloned().unwrap_or_default();
    let mut out: Vec<CloudModel> = vec![];
    for m in list {
        let Some(raw) = m.get("id").or_else(|| m.get("name")).and_then(|x| x.as_str()) else { continue };
        let id = raw.strip_prefix("models/").unwrap_or(raw).to_string();
        let lower = id.to_lowercase();
        if kind != "custom" && kind != "llamacpp" && kind != "lmstudio" && NOT_CHAT.iter().any(|p| lower.contains(p)) {
            continue;
        }
        let (mut vision, mut thinking) = guess_caps(&id);
        let mut context_length = m
            .get("context_length")
            .or_else(|| m.get("context_window"))
            .or_else(|| m.get("max_context_length"))
            .and_then(|x| x.as_u64());
        // OpenRouter describes what each model accepts and supports.
        if let Some(arch) = m.get("architecture") {
            if let Some(out_m) = arch.get("output_modalities").and_then(|x| x.as_array()) {
                if !out_m.iter().any(|x| x.as_str() == Some("text")) {
                    continue;
                }
            }
            if let Some(inp) = arch.get("input_modalities").and_then(|x| x.as_array()) {
                vision = inp.iter().any(|x| x.as_str() == Some("image"));
            }
        }
        let mut reasoning_effort = false;
        if let Some(sp) = m.get("supported_parameters").and_then(|x| x.as_array()) {
            reasoning_effort = sp.iter().any(|x| matches!(x.as_str(), Some("reasoning") | Some("reasoning_effort")));
            thinking = reasoning_effort || sp.iter().any(|x| x.as_str() == Some("include_reasoning"));
        }
        if context_length.is_none() {
            context_length = m.get("top_provider").and_then(|t| t.get("context_length")).and_then(|x| x.as_u64());
        }
        let name = m
            .get("display_name")
            .and_then(|x| x.as_str())
            .or_else(|| m.get("name").and_then(|x| x.as_str()).filter(|n| !n.starts_with("models/")))
            .unwrap_or(&id)
            .to_string();
        out.push(CloudModel { id, name, vision, thinking, reasoning_effort, reasoning_levels: None, context_length });
    }
    out.sort_by(|a, b| a.id.to_lowercase().cmp(&b.id.to_lowercase()));
    out.dedup_by(|a, b| a.id == b.id);
    out
}

pub async fn list_models(kind: &str, base_url: &str, key: Option<&str>) -> Result<Vec<CloudModel>, String> {
    let c = client_for(base_url, Some(Duration::from_secs(30)))?;
    let resp = with_auth(c.get(format!("{}/models", base(base_url))), kind, key)
        .send()
        .await
        .map_err(|e| format!("Could not reach the provider. Check that the server is running and the address is right, or check your internet connection. ({})", strip_url(&e)))?;
    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(redact_key(describe_error(status.as_u16(), &text, "The provider"), key));
    }
    let v: Value = serde_json::from_str(&text).map_err(|_| "The address answered, but not like an AI model server (no model list).".to_string())?;
    let models = parse_models(kind, &v);
    if models.is_empty() {
        return Err("Connected, but the provider returned no chat models.".into());
    }
    Ok(models)
}

fn strip_url(e: &reqwest::Error) -> String {
    // reqwest errors can include the full URL; keep only the cause.
    let mut s = e.to_string();
    if let Some(u) = e.url() {
        s = s.replace(u.as_str(), "the server");
    }
    s
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

fn image_mime(b64: &str) -> &'static str {
    if b64.starts_with("iVBOR") {
        "image/png"
    } else if b64.starts_with("R0lGOD") {
        "image/gif"
    } else if b64.starts_with("UklGR") {
        "image/webp"
    } else {
        "image/jpeg"
    }
}

pub fn build_messages(msgs: &[ChatMsg]) -> Value {
    Value::Array(
        msgs.iter()
            .map(|m| match &m.images {
                Some(imgs) if !imgs.is_empty() && m.role == "user" => {
                    let mut parts = vec![json!({ "type": "text", "text": m.content })];
                    for i in imgs {
                        parts.push(json!({ "type": "image_url", "image_url": { "url": format!("data:{};base64,{}", image_mime(i), i) } }));
                    }
                    json!({ "role": m.role, "content": parts })
                }
                _ => {
                    let mut msg = json!({ "role": m.role, "content": m.content });
                    if let Some(calls) = &m.tool_calls { msg["tool_calls"] = calls.clone(); }
                    if let Some(id) = &m.tool_call_id { msg["tool_call_id"] = json!(id); }
                    msg
                },
            })
            .collect(),
    )
}

pub struct ChatParams<'a> {
    pub kind: &'a str,
    pub base_url: &'a str,
    pub key: Option<&'a str>,
    pub model: &'a str,
    pub messages: &'a [ChatMsg],
    pub temperature: Option<f64>,
    pub reasoning_effort: Option<&'a str>,
    pub tools: Option<&'a Value>,
}

pub(crate) async fn cancelled(flag: &AtomicBool) {
    while !flag.load(Ordering::Relaxed) {
        tokio::time::sleep(Duration::from_millis(80)).await;
    }
}

/// Sends the request, dropping options that a server says it does not accept (some reasoning models refuse
/// a temperature; a few servers do not know stream_options).
async fn send_with_fallbacks(
    c: &reqwest::Client,
    p: &ChatParams<'_>,
    stream: bool,
) -> Result<reqwest::Response, String> {
    let mut body = json!({ "model": p.model, "messages": build_messages(p.messages), "stream": stream });
    if let Some(tools) = p.tools {
        body["tools"] = tools.clone();
    }
    if stream {
        body["stream_options"] = json!({ "include_usage": true });
    }
    if let Some(t) = p.temperature {
        body["temperature"] = json!(t);
    }
    if let Some(effort) = p.reasoning_effort {
        if p.kind == "llamacpp" && matches!(effort, "on" | "off") {
            body["chat_template_kwargs"] = json!({ "enable_thinking": effort == "on" });
        } else if matches!(effort, "none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") {
            body["reasoning_effort"] = json!(effort);
        }
    }
    for _ in 0..3 {
        let resp = with_auth(c.post(format!("{}/chat/completions", base(p.base_url))), p.kind, p.key)
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("Could not reach the provider. Check that it is running, or check your internet connection. ({})", strip_url(&e)))?;
        if resp.status().is_success() {
            return Ok(resp);
        }
        let status = resp.status().as_u16();
        let text = resp.text().await.unwrap_or_default();
        let lower = text.to_lowercase();
        if status == 400 || status == 422 {
            let obj = body.as_object_mut().unwrap();
            if lower.contains("stream_options") && obj.remove("stream_options").is_some() {
                continue;
            }
            if lower.contains("temperature") && obj.remove("temperature").is_some() {
                continue;
            }
        }
        return Err(redact_key(describe_error(status, &text, "The provider"), p.key));
    }
    Err("The provider kept rejecting the request.".into())
}

/// Streams an answer, sending events as they arrive. Returns Err for failures (the caller turns it into an Error event).
pub async fn stream_chat(p: &ChatParams<'_>, cancel: &AtomicBool, emit: &mut (dyn FnMut(StreamEvent) + Send)) -> Result<(), String> {
    let c = client_for(p.base_url, None)?;
    let started = Instant::now();
    let send = Box::pin(send_with_fallbacks(&c, p, true));
    let resp = match select(send, Box::pin(cancelled(cancel))).await {
        Either::Left((r, _)) => r?,
        Either::Right(_) => {
            emit(StreamEvent::Cancelled);
            return Ok(());
        }
    };
    let mut stream = resp.bytes_stream();
    let mut buf: Vec<u8> = Vec::new();
    let mut first_token: Option<Instant> = None;
    let (mut prompt_tokens, mut output_tokens) = (None, None);
    let mut approx_out: u64 = 0;
    let mut finished = false;
    let (mut llama_eval_ns, mut llama_prompt_ns): (Option<u64>, Option<u64>) = (None, None);
    'outer: loop {
        let next = select(Box::pin(stream.next()), Box::pin(cancelled(cancel))).await;
        let eof = match next {
            Either::Left((Some(c), _)) => {
                let chunk = c.map_err(|e| format!("The connection was interrupted. ({})", strip_url(&e)))?;
                buf.extend_from_slice(&chunk);
                false
            }
            Either::Left((None, _)) => {
                // Some compatible servers omit the newline on their final SSE record.
                if !buf.is_empty() { buf.push(b'\n'); }
                true
            },
            Either::Right(_) => {
                emit(StreamEvent::Cancelled);
                return Ok(());
            }
        };
        while let Some(pos) = buf.iter().position(|&b| b == b'\n') {
            let line: Vec<u8> = buf.drain(..=pos).collect();
            let line = String::from_utf8_lossy(&line);
            let line = line.trim();
            let Some(data) = line.strip_prefix("data:") else { continue };
            let data = data.trim();
            if data == "[DONE]" {
                finished = true;
                break 'outer;
            }
            let Ok(v) = serde_json::from_str::<Value>(data) else { continue };
            if let Some(err) = v.get("error") {
                let msg = err.get("message").and_then(|m| m.as_str()).or_else(|| err.as_str()).unwrap_or("The provider reported an error.");
                return Err(redact_key(msg.to_string(), p.key));
            }
            if let Some(u) = v.get("usage").filter(|u| !u.is_null()) {
                prompt_tokens = u.get("prompt_tokens").and_then(|x| x.as_u64()).or(prompt_tokens);
                output_tokens = u.get("completion_tokens").and_then(|x| x.as_u64()).or(output_tokens);
            }
            // llama.cpp adds exact timings to its last message
            if let Some(t) = v.get("timings").filter(|t| t.is_object()) {
                let n = |k: &str| t.get(k).and_then(|x| x.as_f64());
                if let Some(pn) = n("prompt_n") {
                    prompt_tokens = Some((pn + n("cache_n").unwrap_or(0.0)) as u64);
                }
                if let Some(o) = n("predicted_n") {
                    output_tokens = Some(o as u64);
                }
                if let Some(ms) = n("predicted_ms") {
                    llama_eval_ns = Some((ms * 1e6) as u64);
                }
                if let Some(ms) = n("prompt_ms") {
                    llama_prompt_ns = Some((ms * 1e6) as u64);
                }
            }
            let Some(choice) = v.get("choices").and_then(|c| c.get(0)) else { continue };
            // A finish_reason is also a valid completion signal for servers that omit [DONE].
            if choice.get("finish_reason").and_then(|r| r.as_str()).is_some_and(|r| !r.is_empty()) {
                finished = true;
            }
            let Some(delta) = choice.get("delta") else { continue };
            if p.tools.is_some() {
                if let Some(calls) = delta.get("tool_calls").and_then(|v| v.as_array()).filter(|v| !v.is_empty()) {
                    emit(StreamEvent::ToolCalls { format: "openai".into(), calls: calls.clone() });
                }
            }
            let reasoning = delta
                .get("reasoning_content")
                .and_then(|x| x.as_str())
                .or_else(|| delta.get("reasoning").and_then(|x| x.as_str()))
                .unwrap_or("");
            if !reasoning.is_empty() {
                first_token.get_or_insert_with(Instant::now);
                approx_out += 1;
                emit(StreamEvent::Thinking { text: reasoning.to_string() });
            }
            if let Some(t) = delta.get("content").and_then(|x| x.as_str()).filter(|t| !t.is_empty()) {
                first_token.get_or_insert_with(Instant::now);
                approx_out += 1;
                emit(StreamEvent::Token { text: t.to_string() });
            }
        }
        if eof { break; }
    }
    if cancel.load(Ordering::Relaxed) {
        emit(StreamEvent::Cancelled);
        return Ok(());
    }
    if !finished {
        return Err("The connection closed before the model finished its answer. Try again.".into());
    }
    let gen_ns = first_token.map(|t| t.elapsed().as_nanos() as u64);
    emit(StreamEvent::Done {
        prompt_tokens,
        // Some servers send no usage numbers; a rough count is better than a blank.
        output_tokens: output_tokens.or(if approx_out > 0 { Some(approx_out) } else { None }),
        eval_duration_ns: llama_eval_ns.or(gen_ns),
        prompt_eval_duration_ns: llama_prompt_ns,
        load_duration_ns: None,
        total_duration_ns: Some(started.elapsed().as_nanos() as u64),
    });
    Ok(())
}

/// One-shot answer without streaming (chat titles).
pub async fn generate(p: &ChatParams<'_>) -> Result<String, String> {
    let c = client_for(p.base_url, Some(Duration::from_secs(120)))?;
    let resp = send_with_fallbacks(&c, p, false).await?;
    let v: Value = resp.json().await.map_err(|e| strip_url(&e))?;
    Ok(v.get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("message"))
        .and_then(|m| m.get("content"))
        .and_then(|c| c.as_str())
        .unwrap_or_default()
        .to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    /// A tiny OpenAI-style server: returns the canned reply for each request, and records the raw requests.
    async fn mock(replies: Vec<(u16, String, &'static str)>) -> (String, Arc<Mutex<Vec<String>>>) {
        let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = l.local_addr().unwrap();
        let seen = Arc::new(Mutex::new(vec![]));
        let s2 = seen.clone();
        tokio::spawn(async move {
            let mut replies = replies.into_iter();
            loop {
                let (mut sock, _) = l.accept().await.unwrap();
                let mut data = vec![];
                let mut tmp = [0u8; 8192];
                loop {
                    let n = sock.read(&mut tmp).await.unwrap();
                    data.extend_from_slice(&tmp[..n]);
                    let text = String::from_utf8_lossy(&data).to_string();
                    if let Some(h) = text.find("\r\n\r\n") {
                        let cl = text.lines().find_map(|l| l.to_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse::<usize>().unwrap())).unwrap_or(0);
                        if data.len() >= h + 4 + cl {
                            break;
                        }
                    }
                    if n == 0 {
                        break;
                    }
                }
                s2.lock().unwrap().push(String::from_utf8_lossy(&data).to_string());
                let (status, body, ctype) = replies.next().unwrap_or((500, "{}".into(), "application/json"));
                let head = format!("HTTP/1.1 {status} X\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
                let _ = sock.write_all(head.as_bytes()).await;
                let _ = sock.write_all(body.as_bytes()).await;
                let _ = sock.shutdown().await;
            }
        });
        (format!("http://{addr}/v1"), seen)
    }

    fn msgs() -> Vec<ChatMsg> {
        vec![ChatMsg { role: "user".into(), content: "hi".into(), images: None, tool_calls: None, tool_call_id: None }]
    }

    async fn run(p: &ChatParams<'_>) -> (Vec<StreamEvent>, Result<(), String>) {
        let cancel = AtomicBool::new(false);
        let mut evs = vec![];
        let r = stream_chat(p, &cancel, &mut |e| evs.push(e)).await;
        (evs, r)
    }

    #[tokio::test]
    async fn native_tool_deltas_and_schema_are_forwarded() {
        let first = json!({"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"web_search","arguments":"{\"query\":"}}]}}]});
        let second = json!({"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\"today\"}"}}]},"finish_reason":"tool_calls"}]});
        let sse = format!("data: {first}\n\ndata: {second}\n\ndata: [DONE]\n\n");
        let (url, seen) = mock(vec![(200, sse, "text/event-stream")]).await;
        let m = msgs();
        let tools = json!([{"type":"function","function":{"name":"web_search","parameters":{"type":"object"}}}]);
        let p = ChatParams { kind:"custom", base_url:&url, key:None, model:"x", messages:&m, temperature:None, reasoning_effort:None, tools:Some(&tools) };
        let (evs, result) = run(&p).await;
        assert!(result.is_ok());
        assert!(matches!(&evs[0], StreamEvent::ToolCalls { format, calls } if format == "openai" && calls.len() == 1));
        assert!(matches!(&evs[1], StreamEvent::ToolCalls { .. }));
        assert!(matches!(evs.last(), Some(StreamEvent::Done { .. })));
        assert!(seen.lock().unwrap()[0].contains("\"tools\""));
    }

    #[tokio::test]
    async fn streams_text_reasoning_and_usage() {
        let sse = "data: {\"choices\":[{\"delta\":{\"reasoning\":\"hmm \"}}]}\n\n: keepalive\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"Hel\"}}]}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"lo\"},\"finish_reason\":\"stop\"}]}\n\ndata: {\"choices\":[],\"usage\":{\"prompt_tokens\":7,\"completion_tokens\":3}}\n\ndata: [DONE]\n\n";
        let (url, seen) = mock(vec![(200, sse.into(), "text/event-stream")]).await;
        let m = msgs();
        let p = ChatParams { kind: "openrouter", base_url: &url, key: Some("sk-secret"), model: "m/x", messages: &m, temperature: Some(0.5), reasoning_effort: Some("high"), tools: None };
        let (evs, r) = run(&p).await;
        assert!(r.is_ok());
        assert_eq!(evs[0], StreamEvent::Thinking { text: "hmm ".into() });
        assert_eq!(evs[1], StreamEvent::Token { text: "Hel".into() });
        assert_eq!(evs[2], StreamEvent::Token { text: "lo".into() });
        match &evs[3] {
            StreamEvent::Done { prompt_tokens, output_tokens, .. } => {
                assert_eq!(*prompt_tokens, Some(7));
                assert_eq!(*output_tokens, Some(3));
            }
            e => panic!("expected Done, got {e:?}"),
        }
        let req = seen.lock().unwrap()[0].to_lowercase();
        assert!(req.contains("authorization: bearer sk-secret"));
        assert!(req.contains("x-title: prometheus"));
        assert!(req.contains("\"reasoning_effort\":\"high\""));
        assert!(req.contains("/v1/chat/completions"));
    }

    #[tokio::test]
    async fn premature_eof_preserves_partial_text_but_is_not_success() {
        let sse = "data: {\"choices\":[{\"delta\":{\"content\":\"partial\"}}]}\n\n";
        let (url, _) = mock(vec![(200, sse.into(), "text/event-stream")]).await;
        let m = msgs();
        let p = ChatParams { kind: "custom", base_url: &url, key: None, model: "x", messages: &m, temperature: None, reasoning_effort: None, tools: None };
        let (evs, r) = run(&p).await;
        assert!(r.unwrap_err().contains("before the model finished"));
        assert_eq!(evs, vec![StreamEvent::Token { text: "partial".into() }]);
    }

    #[tokio::test]
    async fn finish_reason_without_done_or_final_newline_is_supported() {
        let sse = "data: {\"choices\":[{\"delta\":{\"content\":\"complete\"},\"finish_reason\":\"stop\"}]}";
        let (url, _) = mock(vec![(200, sse.into(), "text/event-stream")]).await;
        let m = msgs();
        let p = ChatParams { kind: "custom", base_url: &url, key: None, model: "x", messages: &m, temperature: None, reasoning_effort: None, tools: None };
        let (evs, r) = run(&p).await;
        assert!(r.is_ok());
        assert_eq!(evs[0], StreamEvent::Token { text: "complete".into() });
        assert!(matches!(evs.last(), Some(StreamEvent::Done { .. })));
    }

    #[tokio::test]
    async fn reads_llama_cpp_timings() {
        let sse = "data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"think\"}}]}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"Hi\"}}]}\n\ndata: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}],\"timings\":{\"cache_n\":10,\"prompt_n\":5,\"prompt_ms\":20.0,\"predicted_n\":40,\"predicted_ms\":500.0}}\n\ndata: [DONE]\n\n";
        let (url, _) = mock(vec![(200, sse.into(), "text/event-stream")]).await;
        let m = msgs();
        let p = ChatParams { kind: "llamacpp", base_url: &url, key: None, model: "gemma", messages: &m, temperature: Some(0.7), reasoning_effort: None, tools: None };
        let (evs, r) = run(&p).await;
        assert!(r.is_ok());
        assert_eq!(evs[0], StreamEvent::Thinking { text: "think".into() });
        match evs.last().unwrap() {
            StreamEvent::Done { prompt_tokens, output_tokens, eval_duration_ns, prompt_eval_duration_ns, .. } => {
                assert_eq!(*prompt_tokens, Some(15));
                assert_eq!(*output_tokens, Some(40));
                assert_eq!(*eval_duration_ns, Some(500_000_000));
                assert_eq!(*prompt_eval_duration_ns, Some(20_000_000));
            }
            e => panic!("expected Done, got {e:?}"),
        }
    }

    #[tokio::test]
    async fn sends_pictures_as_data_urls() {
        let (url, seen) = mock(vec![(200, "data: [DONE]\n\n".into(), "text/event-stream")]).await;
        let m = vec![ChatMsg { role: "user".into(), content: "what is this".into(), images: Some(vec!["iVBORw0KGgo".into()]), tool_calls: None, tool_call_id: None }];
        let p = ChatParams { kind: "openai", base_url: &url, key: None, model: "gpt-4o", messages: &m, temperature: None, reasoning_effort: None, tools: None };
        let (_, r) = run(&p).await;
        assert!(r.is_ok());
        let req = seen.lock().unwrap()[0].clone();
        assert!(req.contains("data:image/png;base64,iVBORw0KGgo"));
        assert!(!req.to_lowercase().contains("authorization"));
    }

    #[tokio::test]
    async fn drops_temperature_when_the_server_refuses_it() {
        let err = "{\"error\":{\"message\":\"Unsupported value: 'temperature' does not support 0.7 with this model.\"}}";
        let (url, seen) = mock(vec![(400, err.into(), "application/json"), (200, "data: {\"choices\":[{\"delta\":{\"content\":\"ok\"}}]}\n\ndata: [DONE]\n\n".into(), "text/event-stream")]).await;
        let m = msgs();
        let p = ChatParams { kind: "openai", base_url: &url, key: Some("k"), model: "o3", messages: &m, temperature: Some(0.7), reasoning_effort: None, tools: None };
        let (evs, r) = run(&p).await;
        assert!(r.is_ok());
        assert_eq!(evs[0], StreamEvent::Token { text: "ok".into() });
        let reqs = seen.lock().unwrap();
        assert!(reqs[0].contains("\"temperature\""));
        assert!(!reqs[1].contains("\"temperature\""));
    }

    #[tokio::test]
    async fn explains_a_bad_key_without_repeating_it() {
        let (url, _) = mock(vec![(401, "{\"error\":{\"message\":\"Incorrect API key provided: sk-secret\"}}".into(), "application/json")]).await;
        let m = msgs();
        let p = ChatParams { kind: "openai", base_url: &url, key: Some("sk-secret"), model: "gpt-4o", messages: &m, temperature: None, reasoning_effort: None, tools: None };
        let (_, r) = run(&p).await;
        let e = r.unwrap_err();
        assert!(e.contains("did not accept the API key"));
        assert!(e.contains("Incorrect API key"));
        assert!(!e.contains("sk-secret"));
    }

    #[test]
    fn only_actual_loopback_hosts_are_local() {
        for url in ["http://localhost:1234/v1", "http://127.0.0.1:8080/v1", "http://[::1]:8080/v1"] {
            assert!(is_local(url), "{url}");
        }
        for url in ["https://localhost.example.com/v1", "http://127.0.0.1.example.com/v1", "http://localhost@remote.example/v1"] {
            assert!(!is_local(url), "{url}");
        }
    }

    #[tokio::test]
    async fn cross_origin_redirect_does_not_forward_inference_body() {
        let target = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let target_addr = target.local_addr().unwrap();
        let source = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let source_addr = source.local_addr().unwrap();
        tokio::spawn(async move {
            let (mut sock, _) = source.accept().await.unwrap();
            let mut request = Vec::new();
            let mut buf = [0; 1024];
            loop {
                let n = sock.read(&mut buf).await.unwrap();
                if n == 0 { return; }
                request.extend_from_slice(&buf[..n]);
                if request.ends_with(b"private prompt") { break; }
            }
            let response = format!("HTTP/1.1 307 Temporary Redirect\r\nLocation: http://{target_addr}/chat\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
            sock.write_all(response.as_bytes()).await.unwrap();
        });
        let url = format!("http://{source_addr}/chat");
        let client = client_for(&url, Some(Duration::from_secs(3))).unwrap();
        assert!(client.post(&url).body("private prompt").send().await.is_err());
        assert!(tokio::time::timeout(Duration::from_millis(100), target.accept()).await.is_err());
    }

    #[tokio::test]
    async fn streaming_errors_do_not_echo_the_api_key() {
        let sse = "data: {\"error\":{\"message\":\"Rejected sk-secret\"}}\n\n";
        let (url, _) = mock(vec![(200, sse.into(), "text/event-stream")]).await;
        let m = msgs();
        let p = ChatParams { kind: "openai", base_url: &url, key: Some("sk-secret"), model: "x", messages: &m, temperature: None, reasoning_effort: None, tools: None };
        let (_, r) = run(&p).await;
        let error = r.unwrap_err();
        assert!(error.contains("[redacted]"));
        assert!(!error.contains("sk-secret"));
    }

    #[tokio::test]
    async fn stop_works_before_the_first_word() {
        // a server that accepts the request and then says nothing
        let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = l.local_addr().unwrap();
        tokio::spawn(async move {
            let (_s, _) = l.accept().await.unwrap();
            tokio::time::sleep(Duration::from_secs(30)).await;
        });
        let url = format!("http://{addr}/v1");
        let m = msgs();
        let cancel = Arc::new(AtomicBool::new(false));
        let c2 = cancel.clone();
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(300)).await;
            c2.store(true, Ordering::Relaxed);
        });
        let p = ChatParams { kind: "custom", base_url: &url, key: None, model: "x", messages: &m, temperature: None, reasoning_effort: None, tools: None };
        let mut evs = vec![];
        let r = stream_chat(&p, &cancel, &mut |e| evs.push(e)).await;
        assert!(r.is_ok());
        assert_eq!(evs, vec![StreamEvent::Cancelled]);
    }

    #[tokio::test]
    async fn lists_and_filters_models() {
        let body = serde_json::json!({"data":[
            {"id":"gpt-4o"},{"id":"text-embedding-3-small"},{"id":"whisper-1"},{"id":"o3-mini"}
        ]});
        let (url, seen) = mock(vec![(200, body.to_string(), "application/json")]).await;
        let list = list_models("openai", &url, Some("k")).await.unwrap();
        let ids: Vec<_> = list.iter().map(|m| m.id.as_str()).collect();
        assert_eq!(ids, vec!["gpt-4o", "o3-mini"]);
        assert!(list[0].vision && list[1].thinking);
        assert!(seen.lock().unwrap()[0].contains("GET /v1/models"));
    }

    #[test]
    fn reads_openrouter_details() {
        let v = serde_json::json!({"data":[
            {"id":"anthropic/claude-x","name":"Anthropic: Claude X","context_length":200000,
             "architecture":{"input_modalities":["text","image"],"output_modalities":["text"]},
             "supported_parameters":["reasoning","tools"]},
            {"id":"img/only","architecture":{"output_modalities":["image"]}}
        ]});
        let l = parse_models("openrouter", &v);
        assert_eq!(l.len(), 1);
        assert!(l[0].vision && l[0].thinking);
        assert_eq!(l[0].context_length, Some(200000));
        assert_eq!(l[0].name, "Anthropic: Claude X");
    }

    #[test]
    fn local_llama_servers_keep_every_model() {
        // llama-server and LM Studio name models after their files; nothing is filtered out by name.
        let v = serde_json::json!({"data":[{"id":"Llama-3.1-8B-Instruct-Q4_K_M.gguf"},{"id":"llama-guard-3-8b.gguf"}]});
        assert_eq!(parse_models("llamacpp", &v).len(), 2);
        assert_eq!(parse_models("lmstudio", &v).len(), 2);
        assert_eq!(parse_models("openrouter", &v).len(), 1);
    }

    #[test]
    fn gemini_ids_lose_their_prefix() {
        let v = serde_json::json!({"data":[{"id":"models/gemini-2.5-flash"},{"id":"models/text-embedding-004"}]});
        let l = parse_models("gemini", &v);
        assert_eq!(l.len(), 1);
        assert_eq!(l[0].id, "gemini-2.5-flash");
    }
}
