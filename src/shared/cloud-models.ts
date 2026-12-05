// Settings placeholders and the request adapters use the same service defaults.
const deepseek = "https://api.deepseek.com/v1";
const mimo = "https://api.xiaomimimo.com/v1";

export const CLOUD_DEFAULTS = {
  openai: {
    family: "OpenAI",
    name: "OpenAI GPT",
    base: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
  },
  claude: {
    family: "Claude",
    name: "Anthropic Claude",
    base: "https://api.anthropic.com",
    model: "claude-haiku-4-5",
  },
  gemini: {
    family: "Gemini",
    name: "Google Gemini",
    base: "https://generativelanguage.googleapis.com",
    model: "gemini-3.1-flash-lite",
  },
  deepseek: { family: "DeepSeek", name: "DeepSeek Flash", base: deepseek, model: "deepseek-flash" },
  "deepseek-reason": {
    family: "DeepSeek",
    name: "DeepSeek Pro",
    base: deepseek,
    model: "deepseek-v4-pro",
  },
  mimo: { family: "MiMo", name: "小米 MiMo", base: mimo, model: "mimo-v2.6-flash" },
  "mimo-pro": { family: "MiMo", name: "小米 MiMo Pro", base: mimo, model: "mimo-v2.6-pro" },
} as const;

export type CloudId = keyof typeof CLOUD_DEFAULTS;
