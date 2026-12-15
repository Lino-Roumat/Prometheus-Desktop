# Prometheus

A private desktop app for chatting with your local AI models (via [Ollama](https://ollama.com)).

## Install

1. Install [Ollama](https://ollama.com/download) and download at least one model.
2. Download **Prometheus_x.y.z_x64-setup.exe** from the [latest release](https://github.com/Lino-Roumat/prometheus-desktop/releases/latest) and double-click it.
   - If Windows shows "Windows protected your PC", click **More info**, then **Run anyway**.
3. Updates: Prometheus checks for new versions when it starts. Click **Update now** and it installs and restarts by itself.

## Features

- Streaming chat with any Ollama model, with a model picker per chat
- Chat history with search, rename, pin and delete
- Projects: group chats and give them shared instructions and a default model
- Markdown, code blocks with copy, tables, and "thinking" display for reasoning models
- Settings for system prompt, creativity, context length and theme
- One-click automatic updates
- Action bar under every answer: copy, read aloud, regenerate, answer with another model, translate, save to Notes, delete, export
- Usage details (tokens, speed, time to first word) and a context gauge with summarize-and-continue
- Edit and resend messages, flip between answer versions
- Saved prompts with /, Notes, keyboard shortcuts (Ctrl+N, Ctrl+K, Esc)

## Roadmap

Knowledge bases (chat with your documents), long-term memory, web search, voice and more.

## Development

Built with Tauri 2, React, TypeScript and Rust. Releases are built by GitHub Actions on every push to `main` that bumps the version in `src-tauri/tauri.conf.json`.

```
npm install
npm run tauri dev
```
