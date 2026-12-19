mod llama_core;
mod llamacpp;
mod ollama;
mod provider_core;
mod providers;
mod shortcut_icon;
mod web_search;
mod mcp;
mod github_oauth;
mod browser;

use tauri::Manager;
use tauri_plugin_sql::{Migration, MigrationKind};

fn migrations() -> Vec<Migration> {
    vec![
        Migration {
            version: 1,
            description: "initial schema",
            sql: include_str!("../migrations/001_init.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "usage stats, answer versions, notes, prompts",
            sql: include_str!("../migrations/002_v0_2.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "link old answers to their questions",
            sql: include_str!("../migrations/003_backfill_reply_to.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "starter saved prompts",
            sql: include_str!("../migrations/004_seed_prompts.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "rename CamelAi to Prometheus",
            sql: include_str!("../migrations/005_rename_prometheus.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 6,
            description: "chat folders",
            sql: include_str!("../migrations/006_folders.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 7,
            description: "chat and project icons, thinking time",
            sql: include_str!("../migrations/007_icons_thinking.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 8,
            description: "pictures and files attached to messages",
            sql: include_str!("../migrations/008_attachments.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 9,
            description: "knowledge collections, documents and search chunks",
            sql: include_str!("../migrations/009_knowledge.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 10,
            description: "knowledge collections linked to projects",
            sql: include_str!("../migrations/010_project_knowledge.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 11,
            description: "creations and their versions",
            sql: include_str!("../migrations/011_creations.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 12,
            description: "atomic message insertion metadata",
            sql: include_str!("../migrations/012_message_insert.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 13,
            description: "local persistent memory",
            sql: include_str!("../migrations/013_memory.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 14,
            description: "local unified search index",
            sql: include_str!("../migrations/014_unified_search.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 15,
            description: "memory v2: ids, history, pins, usage",
            sql: include_str!("../migrations/015_memory_v2.sql"),
            kind: MigrationKind::Up,
        },
    ]
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder
            .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.unminimize();
                    let _ = w.set_focus();
                }
            }))
            .plugin(tauri_plugin_updater::Builder::new().build());
    }

    let app_commands: fn(tauri::ipc::Invoke<tauri::Wry>) -> bool = tauri::generate_handler![
ollama::ollama_status,
            ollama::ollama_models,
            ollama::ollama_chat,
            ollama::ollama_cancel,
            ollama::ollama_generate,
            ollama::ollama_embed,
            web_search::web_search,
            mcp::connector_test,
            mcp::connector_disconnect,
            mcp::connector_call,
            github_oauth::github_oauth_start,
            github_oauth::github_oauth_poll,
            github_oauth::github_oauth_cancel,
            github_oauth::github_oauth_test,
            github_oauth::github_oauth_disconnect,
            github_oauth::github_oauth_call,
            ollama::write_text_file,
            ollama::write_binary_file,
            ollama::ollama_pull,
            ollama::ollama_delete,
            ollama::system_ram_gb,
            providers::provider_key_set,
            providers::provider_key_status,
            providers::provider_key_clear,
            providers::provider_models,
            providers::provider_chat,
            providers::provider_generate,
            shortcut_icon::apply_shortcut_icon,
            llamacpp::llamacpp_probe,
            llamacpp::llamacpp_detect,
            llamacpp::llamacpp_list_gguf,
            llamacpp::llamacpp_server_state,
            llamacpp::llamacpp_start,
            llamacpp::llamacpp_stop,
            browser::browser_open,
            browser::browser_layout,
            browser::browser_close,
            browser::browser_status,
            browser::browser_history,
            browser::browser_read_page,
        ];
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                // The database keeps its original file name so existing chats carry over.
        .add_migrations("sqlite:camelai.db", migrations())
                .build(),
        )
        .manage(ollama::StreamRegistry::default())
        .manage(github_oauth::GithubAuth::default())
        .manage(browser::BrowserState::default())
        .manage(llamacpp::LlamaServer::default())
        .invoke_handler(move |invoke| {
            // Custom app commands never accept calls from a website webview.
            if invoke.message.webview_ref().label() != "main" {
                invoke.resolver.reject("Website webviews cannot call Prometheus commands.");
                true
            } else { app_commands(invoke) }
        })
        .build(tauri::generate_context!())
        .expect("error while running Prometheus")
        .run(|app, event| {
            // A llama-server that Prometheus started is stopped when Prometheus closes.
            if let tauri::RunEvent::Exit = event {
                app.state::<llamacpp::LlamaServer>().stop();
            }
        });
}
