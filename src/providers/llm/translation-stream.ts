import type { TranslationRequest, TranslationResult } from "@shared/types";
import type { ChatMessage } from "@shared/stream-protocol";
import { ProviderError } from "@shared/provider-error";
import { buildSystemPrompt, buildUserPrompt, parseDeep } from "./prompt";

export function translationMessages(req: TranslationRequest): ChatMessage[] {
  return [
    { role: "system", content: buildSystemPrompt(req.mode, req) },
    { role: "user", content: buildUserPrompt(req) },
  ];
}

export async function* translationResults(
  chunks: AsyncIterable<string>,
  mode: TranslationRequest["mode"],
  provider: string
): AsyncGenerator<Partial<TranslationResult>> {
  let buffer = "",
    completePreview: string | undefined;
  for await (const chunk of chunks) {
    buffer += chunk;
    if (mode !== "deep") {
      yield { translatedText: buffer };
    } else {
      // Once the preview field closes, later explanation chunks cannot change it.
      if (completePreview !== undefined) {
        yield { translatedText: completePreview };
      } else {
        const match = /"translatedText"\s*:\s*"([^"]*)(")?/.exec(buffer);
        const preview = match?.[1] ?? "";
        if (match?.[2]) completePreview = preview;
        yield { translatedText: preview };
      }
    }
  }
  if (provider === "ollama" && !buffer.trim()) {
    throw new ProviderError({
      code: "EMPTY_RESULT",
      providerId: provider,
      retryable: true,
      userMessage: "本地 Qwen 没有返回译文。",
    });
  }
  if (mode !== "deep") {
    yield { translatedText: buffer.trim(), provider };
    return;
  }
  const parsed = parseDeep(buffer);
  yield {
    translatedText: parsed.translatedText || buffer,
    phonetic: parsed.phonetic,
    alternatives: parsed.alternatives,
    explanation: parsed.explanation,
    examples: parsed.examples,
    partOfSpeech: parsed.partOfSpeech,
    provider,
  };
}
