export interface Project {
  id: string;
  name: string;
  instructions: string;
  model: string | null;
  created_at: number;
  updated_at: number;
}

export interface Chat {
  id: string;
  project_id: string | null;
  title: string;
  model: string | null;
  pinned: number;
  created_at: number;
  updated_at: number;
}

export interface Message {
  id: string;
  chat_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  thinking: string | null;
  model: string | null;
  error: string | null;
  tokens_per_sec: number | null;
  created_at: number;
}

export interface Settings {
  ollamaUrl: string;
  defaultModel: string;
  systemPrompt: string;
  temperature: number;
  numCtx: number;
  theme: "dark" | "light" | "system";
  autoUpdate: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  ollamaUrl: "http://127.0.0.1:11434",
  defaultModel: "",
  systemPrompt: "You are CamelAi, a helpful, accurate and friendly assistant running locally on the user's computer.",
  temperature: 0.7,
  numCtx: 8192,
  theme: "dark",
  autoUpdate: true,
};

export interface ModelInfo {
  name: string;
  size: number;
  parameter_size: string | null;
  family: string | null;
}
