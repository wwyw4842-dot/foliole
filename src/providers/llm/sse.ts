import { ProviderError } from "@shared/provider-error";

export function readSSE(response: Response, signal?: AbortSignal) {
  return readLines(response, "sse", signal);
}

export function readJSONLines(response: Response, signal?: AbortSignal) {
  return readLines(response, "jsonl", signal);
}

async function* readLines(response: Response, format: "sse" | "jsonl", signal?: AbortSignal) {
  if (!response.body) {
    throw new ProviderError({
      code: "RESPONSE_BODY_UNAVAILABLE",
      retryable: true,
      userMessage: "Response body not available",
    });
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      if (signal?.aborted) {
        reader.cancel().catch(() => undefined);
        return;
      }
      const { value, done } = await reader.read();
      if (!done) buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline !== -1 || (done && buffer.length > 0)) {
        const terminated = newline !== -1;
        const line = (terminated ? buffer.slice(0, newline) : buffer).trim();
        buffer = terminated ? buffer.slice(newline + 1) : "";
        if (format === "jsonl") {
          if (line) yield line;
        } else if (line.startsWith("data:")) {
          const data = line.slice(5).trim();
          if (data === "[DONE]") return;
          if (data || terminated) yield data;
        }
        newline = buffer.indexOf("\n");
      }
      if (done) return;
    }
  } finally {
    reader.releaseLock();
  }
}
