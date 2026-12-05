import {
  ChatCompletionStreamChunkSchema,
  ClaudeStreamChunkSchema,
  GeminiStreamChunkSchema,
  OllamaChatChunkSchema,
} from "@shared/validation";

import type { ZodType } from "zod";
import { ProviderError } from "@shared/provider-error";

// A malformed or non-content frame is skipped; the next stream frame is independent.
function parseFrame<T>(schema: ZodType<T>, data: string, providerId: string): T | undefined {
  let frame: unknown;
  try {
    frame = JSON.parse(data);
  } catch {
    return undefined;
  }
  if (frame && typeof frame === "object" && "error" in frame && frame.error) {
    const error = frame.error;
    const status = typeof error === "object" && "code" in error && typeof error.code === "number"
      ? error.code : undefined;
    throw new ProviderError({
      code: "HTTP_ERROR", providerId, status,
      userMessage: `${providerId} 中断了响应，请重试或检查服务状态。`,
    });
  }
  return schema.safeParse(frame).data;
}

export function parseChatCompletionsDelta(data: string, providerId: string): string {
  return parseFrame(ChatCompletionStreamChunkSchema, data, providerId)?.choices?.[0]?.delta?.content ?? "";
}

export function parseClaudeDelta(data: string, providerId: string): string {
  const chunk = parseFrame(ClaudeStreamChunkSchema, data, providerId);
  return chunk?.type === "content_block_delta" && chunk.delta?.type === "text_delta"
    ? chunk.delta.text || ""
    : "";
}

export function parseGeminiDelta(data: string, providerId: string): string {
  const parts = parseFrame(GeminiStreamChunkSchema, data, providerId)?.candidates?.[0]?.content?.parts;
  return parts?.map((part) => part.text || "").join("") ?? "";
}

export function parseOllamaDelta(line: string): { text: string; done: boolean } {
  const chunk = parseFrame(OllamaChatChunkSchema, line, "ollama");
  return { text: chunk?.message?.content || "", done: Boolean(chunk?.done) };
}
