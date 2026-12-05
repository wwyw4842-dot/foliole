import { ProviderError } from "@shared/provider-error";
import type { ChatMessage } from "@shared/stream-protocol";
import type { ProviderContext } from "../types";
import { cloudStream, isCloudId, type CloudId } from "./cloud";
import { DEFAULT_OLLAMA_BASE, DEFAULT_OLLAMA_MODEL, ollamaText } from "./ollama";

export type { ChatMessage } from "@shared/stream-protocol";
export type LLMProviderId = CloudId | "ollama";

export async function* streamChat(
  providerId: string,
  messages: ChatMessage[],
  ctx: ProviderContext
): AsyncGenerator<string, void, unknown> {
  if (isCloudId(providerId)) {
    yield* cloudStream(providerId, ctx, messages, 0.4, 2048);
    return;
  }
  if (providerId !== "ollama") {
    throw new ProviderError({
      code: "UNSUPPORTED_PROVIDER",
      providerId,
      retryable: false,
      userMessage: `Provider ${providerId} does not support freeform chat`,
    });
  }
  const base = (ctx.credentials?.apiBase?.trim() || DEFAULT_OLLAMA_BASE).replace(/\/$/, "");
  const model = ctx.credentials?.model?.trim() || DEFAULT_OLLAMA_MODEL;
  const response = await fetch(`${base}/api/chat`, {
    method: "POST",
    signal: ctx.signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      stream: true,
      keep_alive: "30m",
      options: { temperature: 0.2 },
      messages,
    }),
  });
  if (!response.ok) {
    throw new ProviderError({
      code: "HTTP_ERROR",
      providerId,
      status: response.status,
      userMessage: `Ollama ${response.status}`,
    });
  }
  yield* ollamaText(response, ctx.signal);
}
