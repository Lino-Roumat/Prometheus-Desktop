//! llama.cpp engine commands: find a running llama-server, ask what it runs, list .gguf model files,
//! and start or stop a llama-server that Prometheus runs itself (stopped again when Prometheus closes).

use crate::llama_core as core;
use core::{GgufFile, Probe, StartConfig};
use serde::Serialize;
use std::collections::VecDeque;
use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};

const LOG_LINES: usize = 300;

struct Running {
    child: Child,
    port: u16,
    model_path: String,
}

#[derive(Default)]
pub struct LlamaServer {
    running: Mutex<Option<Running>>,
    log: Arc<Mutex<VecDeque<String>>>,
    /// how the last run ended, when it ended on its own
    last_exit: Mutex<Option<i32>>,
}

impl LlamaServer {
    /// Stops the server Prometheus started, if any. Called when Prometheus closes.
    pub fn stop(&self) {
        if let Some(mut r) = self.running.lock().unwrap().take() {
            let _ = r.child.kill();
            let _ = r.child.wait();
        }
    }
    fn push_log(log: &Arc<Mutex<VecDeque<String>>>, line: String) {
        let mut l = log.lock().unwrap();
        if l.len() >= LOG_LINES {
            l.pop_front();
        }
        l.push_back(line);
    }
}

#[derive(Serialize)]
pub struct ServerState {
    running: bool,
    port: Option<u16>,
    model_path: Option<String>,
    pid: Option<u32>,
    /// set when the server stopped by itself (for example it could not load the model)
    exit_code: Option<i32>,
    log: Vec<String>,
}

#[tauri::command]
pub async fn llamacpp_probe(base_url: String) -> Probe {
    core::probe(&base_url).await
}

#[tauri::command]
pub async fn llamacpp_detect() -> Vec<Probe> {
    core::detect(core::COMMON_PORTS).await
}

#[tauri::command]
pub fn llamacpp_list_gguf(dir: String) -> Result<Vec<GgufFile>, String> {
    core::list_gguf(&dir)
}

#[tauri::command]
pub fn llamacpp_server_state(state: tauri::State<'_, LlamaServer>) -> ServerState {
    let mut g = state.running.lock().unwrap();
    // notice a server that stopped by itself
    if let Some(r) = g.as_mut() {
        if let Ok(Some(status)) = r.child.try_wait() {
            *state.last_exit.lock().unwrap() = Some(status.code().unwrap_or(-1));
            *g = None;
        }
    }
    let log: Vec<String> = state.log.lock().unwrap().iter().cloned().collect();
    match g.as_ref() {
        Some(r) => ServerState { running: true, port: Some(r.port), model_path: Some(r.model_path.clone()), pid: Some(r.child.id()), exit_code: None, log },
        None => ServerState { running: false, port: None, model_path: None, pid: None, exit_code: *state.last_exit.lock().unwrap(), log },
    }
}

#[tauri::command]
pub async fn llamacpp_start(cfg: StartConfig, state: tauri::State<'_, LlamaServer>) -> Result<u32, String> {
    core::check_server_path(&cfg.server_path)?;
    core::check_model_path(&cfg.model_path)?;
    if let Some(mm) = cfg.mmproj_path.as_deref().filter(|s| !s.trim().is_empty()) {
        core::check_model_path(mm)?;
    }
    let args = core::build_args(&cfg)?;
    // a server already answering on that port (started outside Prometheus, or still running)
    let busy = core::probe(&format!("http://127.0.0.1:{}/v1", cfg.port)).await;
    let ours = state.running.lock().unwrap().as_ref().map(|r| r.port == cfg.port).unwrap_or(false);
    if busy.state != "down" && !ours {
        return Err(format!("Something is already running on port {}. If it is llama-server, Prometheus can use it as it is; otherwise pick another port.", cfg.port));
    }
    state.stop();
    *state.last_exit.lock().unwrap() = None;
    state.log.lock().unwrap().clear();

    let mut cmd = Command::new(&cfg.server_path);
    cmd.args(&args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    // run from llama.cpp's own folder so it finds its DLLs (CUDA, Vulkan...)
    if let Some(dir) = std::path::Path::new(&cfg.server_path).parent() {
        cmd.current_dir(dir);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = cmd.spawn().map_err(|e| format!("Could not start llama-server: {e}"))?;
    for pipe in [child.stdout.take().map(|p| Box::new(p) as Box<dyn std::io::Read + Send>), child.stderr.take().map(|p| Box::new(p) as Box<dyn std::io::Read + Send>)].into_iter().flatten() {
        let log = state.log.clone();
        std::thread::spawn(move || {
            for line in BufReader::new(pipe).lines().map_while(Result::ok) {
                LlamaServer::push_log(&log, line);
            }
        });
    }
    let pid = child.id();
    LlamaServer::push_log(&state.log, format!("> llama-server {}", args.iter().map(|a| if a.contains(' ') { format!("\"{a}\"") } else { a.clone() }).collect::<Vec<_>>().join(" ")));
    *state.running.lock().unwrap() = Some(Running { child, port: cfg.port, model_path: cfg.model_path.clone() });
    Ok(pid)
}

#[tauri::command]
pub fn llamacpp_stop(state: tauri::State<'_, LlamaServer>) {
    state.stop();
    *state.last_exit.lock().unwrap() = None;
}
