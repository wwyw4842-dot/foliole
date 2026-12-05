import { CLOUD_DEFAULTS, type CloudId } from "@shared/cloud-models";
import { ProviderError } from "@shared/provider-error";
import type { ChatMessage } from "@shared/stream-protocol";
import type { ProviderContext, TranslationProvider } from "../types";
import { parseChatCompletionsDelta, parseClaudeDelta, parseGeminiDelta } from "./delta-parsers";
import { readSSE } from "./sse";
import { translationMessages, translationResults } from "./translation-stream";

export type { CloudId } from "@shared/cloud-models";

const descriptions = {
  OpenAI: "OpenAI 兼容接口，支持自定义服务地址。",
  DeepSeek: "DeepSeek 官方 API，支持流式翻译与深度解读。",
  MiMo: "小米 MiMo 官方 API，支持流式翻译与深度解读。",
  Claude: "Anthropic Messages API，流式输出。",
  Gemini: "Gemini API，支持流式输出。",
};

export function isCloudId(id: string): id is CloudId {
  return Object.hasOwn(CLOUD_DEFAULTS, id);
}

// Translation and freeform chat share the wire protocol; callers choose their own token budget and temperature.
export function cloudStream(
  id: CloudId,
  ctx: ProviderContext,
  messages: ChatMessage[],
  temperature: number,
  maxTokens: number
) {
  const { family: label, base: defaultBase, model: defaultModel } = CLOUD_DEFAULTS[id];
  const apiKey = ctx.credentials?.apiKey?.trim();
  if (!apiKey) {
    throw new ProviderError({
      code: "MISSING_CREDENTIALS",
      providerId: id,
      retryable: false,
      userMessage: `${label} 需要配置 API Key`,
    });
  }
  const base = (ctx.credentials?.apiBase?.trim() || defaultBase).replace(/\/$/, "");
  const model = ctx.credentials?.model?.trim() || defaultModel;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  let url: string, body: object, delta: (data: string, providerId: string) => string;
  if (label === "Claude") {
    url = `${base}/v1/messages`;
    headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
    headers["anthropic-dangerous-direct-browser-access"] = "true";
    body = {
      model,
      stream: true,
      max_tokens: maxTokens,
      system: messages.find((m) => m.role === "system")?.content || "",
      messages: messages.filter((m) => m.role !== "system"),
    };
    delta = parseClaudeDelta;
  } else if (label === "Gemini") {
    url = `${base}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
    if (base === defaultBase) headers["x-goog-api-key"] = apiKey;
    else url += `&key=${encodeURIComponent(apiKey)}`; // Existing custom Gemini gateways use query authentication.
    const system = messages.find((m) => m.role === "system")?.content;
    body = {
      systemInstruction: system ? { role: "system", parts: [{ text: system }] } : undefined,
      contents: messages
        .filter((m) => m.role !== "system")
        .map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
      generationConfig: { temperature, maxOutputTokens: maxTokens },
    };
    delta = parseGeminiDelta;
  } else {
    url = `${base}/chat/completions`;
    headers.Authorization = `Bearer ${apiKey}`;
    // MiMo 2.6 manages temperature in its default thinking mode.
    body = label === "MiMo" && model.startsWith("mimo-v2.6-")
      ? { model, stream: true, messages }
      : { model, stream: true, temperature, messages };
    delta = parseChatCompletionsDelta;
  }
  async function* read() {
    const response = await fetch(url, {
      method: "POST",
      headers,
      signal: ctx.signal,
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const auth = response.status === 401 || (label === "Gemini" && response.status === 403);
      throw new ProviderError({
        code: auth ? "AUTHENTICATION_FAILURE" : "HTTP_ERROR",
        providerId: id,
        status: response.status,
        userMessage: auth ? `${label} authentication failed` : `${label} ${response.status}`,
      });
    }
    for await (const line of readSSE(response, ctx.signal)) {
      const text = delta(line, id);
      if (text) yield text;
    }
  }
  return read();
}

export function cloudProvider(id: CloudId): TranslationProvider {
  const { family, name: displayName } = CLOUD_DEFAULTS[id];
  return {
    id,
    displayName,
    description: descriptions[family],
    capabilities: { stream: true, deep: true, needsCredentials: true, langs: "*" },
    async translate(req, ctx) {
      const chunks = cloudStream(
        id,
        ctx,
        translationMessages(req),
        req.mode === "deep" ? 0.2 : 0,
        1024
      );
      return translationResults(chunks, req.mode, id);
    },
  };
}
