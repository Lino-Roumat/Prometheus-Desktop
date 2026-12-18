//! Cloud model providers. API keys live in the operating system's credential store
//! (Windows Credential Manager) and are only ever read here, in Rust. The web part of the
//! app can save or delete a key and ask whether one exists, but can never read it back.
//! All requests to providers are made from here, not from the webview.

use crate::ollama::StreamRegistry;
use crate::provider_core as core;
use core::{ChatMsg, ChatParams, CloudModel, StreamEvent};
use serde::Deserialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::ipc::Channel;
use tauri::State;

fn entry(provider_id: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new("Prometheus", &format!("provider:{provider_id}")).map_err(|e| format!("Could not open the secure key store: {e}"))
}

pub(crate) fn read_key(provider_id: &str) -> Result<Option<String>, String> {
    match entry(provider_id)?.get_password() {
        Ok(k) => Ok(Some(k)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("Could not read the key from the secure key store: {e}")),
    }
}

#[tauri::command]
pub fn provider_key_set(provider_id: String, key: String) -> Result<(), String> {
    let key = key.trim();
    if key.is_empty() {
        return Err("The key is empty.".into());
    }
    entry(&provider_id)?.set_password(key).map_err(|e| format!("Could not save the key in the secure key store: {e}"))
}

#[tauri::command]
pub fn provider_key_status(provider_id: String) -> Result<bool, String> {
    Ok(read_key(&provider_id)?.is_some())
}

#[tauri::command]
pub fn provider_key_clear(provider_id: String) -> Result<(), String> {
    match entry(&provider_id)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("Could not remove the key: {e}")),
    }
}

/// Lists the models a provider offers. Also serves as "Test connection". `api_key` is used instead of the
/// saved key when given (testing a key before it is saved).
#[tauri::command]
pub async fn provider_models(kind: String, base_url: String, provider_id: String, api_key: Option<String>) -> Result<Vec<CloudModel>, String> {
    let key = match api_key.filter(|k| !k.trim().is_empty()) {
        Some(k) => Some(k),
        None => read_key(&provider_id)?,
    };
    core::list_models(&kind, &base_url, key.as_deref()).await
}

#[derive(Deserialize)]
pub struct ProviderChatRequest {
    request_id: String,
    provider_id: String,
    kind: String,
    base_url: String,
    model: String,
    messages: Vec<ChatMsg>,
    temperature: Option<f64>,
    reasoning_effort: Option<String>,
    tools: Option<serde_json::Value>,
}

#[tauri::command]
pub async fn provider_chat(req: ProviderChatRequest, on_event: Channel<StreamEvent>, registry: State<'_, StreamRegistry>) -> Result<(), String> {
    let cancel = Arc::new(AtomicBool::new(false));
    registry.register(&req.request_id, cancel.clone());
    let result = async {
        if cancel.load(Ordering::Relaxed) {
            let _ = on_event.send(StreamEvent::Cancelled);
            return Ok(());
        }
        let key = read_key(&req.provider_id)?;
        let p = ChatParams { kind: &req.kind, base_url: &req.base_url, key: key.as_deref(), model: &req.model, messages: &req.messages, temperature: req.temperature, reasoning_effort: req.reasoning_effort.as_deref(), tools: req.tools.as_ref() };
        core::stream_chat(&p, &cancel, &mut |e| {
            let _ = on_event.send(e);
        })
        .await
    }
    .await;
    registry.remove(&req.request_id);
    if let Err(message) = result {
        let _ = on_event.send(StreamEvent::Error { message });
    }
    Ok(())
}

/// One-shot answer without streaming (chat titles).
#[tauri::command]
pub async fn provider_generate(provider_id: String, kind: String, base_url: String, model: String, messages: Vec<ChatMsg>) -> Result<String, String> {
    let key = read_key(&provider_id)?;
    let p = ChatParams { kind: &kind, base_url: &base_url, key: key.as_deref(), model: &model, messages: &messages, temperature: Some(0.2), reasoning_effort: None, tools: None };
    core::generate(&p).await
}
