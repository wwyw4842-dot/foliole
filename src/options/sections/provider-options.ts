import { CLOUD_DEFAULTS } from "@shared/cloud-models";

export type ConnectionField = "apiKey" | "apiUser" | "apiBase" | "model";

interface Field {
  key: ConnectionField;
  label: string;
  placeholder?: string;
}

export interface ProviderOption {
  id: string;
  name: string;
  fields: Field[];
  keyRequired?: boolean;
  consoleUrl?: string;
  note?: string;
  llm?: boolean;
}

function cloud(id: keyof typeof CLOUD_DEFAULTS, consoleUrl: string): ProviderOption {
  return {
    id, name: CLOUD_DEFAULTS[id].name, consoleUrl, llm: true, keyRequired: true,
    fields: [
      { key: "apiKey", label: "API Key" },
      { key: "model", label: "模型", placeholder: CLOUD_DEFAULTS[id].model },
      { key: "apiBase", label: "服务地址", placeholder: CLOUD_DEFAULTS[id].base },
    ],
  };
}

export const providerOptions: ProviderOption[] = [
  {
    id: "mymemory", name: "MyMemory", note: "可直接使用，也可以填写账户信息。",
    fields: [
      { key: "apiKey", label: "API Key（可选）" },
      { key: "apiUser", label: "注册邮箱" },
    ],
  },
  { id: "google", name: "Google 翻译", note: "可直接使用。", fields: [] },
  { id: "bing", name: "Bing 翻译", note: "可直接使用。", fields: [] },
  { id: "volcano", name: "火山翻译", note: "可直接使用。", fields: [] },
  {
    id: "deepl", name: "DeepL", keyRequired: true, consoleUrl: "https://www.deepl.com/your-account/keys",
    fields: [
      { key: "apiKey", label: "API Key" },
      { key: "apiBase", label: "服务地址", placeholder: "https://api-free.deepl.com" },
    ],
  },
  cloud("openai", "https://platform.openai.com/api-keys"),
  cloud("deepseek", "https://platform.deepseek.com/api_keys"),
  cloud("deepseek-reason", "https://platform.deepseek.com/api_keys"),
  cloud("mimo", "https://platform.xiaomimimo.com/console/api-keys"),
  cloud("mimo-pro", "https://platform.xiaomimimo.com/console/api-keys"),
  cloud("claude", "https://platform.claude.com/keys/api-keys"),
  cloud("gemini", "https://aistudio.google.com/apikey"),
  {
    id: "ollama", name: "Ollama（本机）", llm: true, note: "先启动本机 Ollama 并安装要用的模型。",
    fields: [
      { key: "model", label: "模型", placeholder: "qwen2.5:0.5b" },
      { key: "apiBase", label: "服务地址", placeholder: "http://127.0.0.1:11434" },
    ],
  },
];
