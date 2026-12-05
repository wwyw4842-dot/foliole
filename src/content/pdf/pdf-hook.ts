import { send } from "@shared/messaging-client";
import type { Settings } from "@shared/types";
import { createLimiter } from "@shared/concurrency";
import { observePdfTextLayers } from "./pdf-detector";

// 与沉浸式翻译一致，PDF 文本层逐层翻译同样需要限流，
// 防止大文档一次性涌入大量请求触发后端限流。
const MAX_CONCURRENCY = 3;

let stopSession: (() => void) | null = null;

export function enablePdfMode(settings: Settings): void {
  if (stopSession) return;
  const seen = new WeakSet<HTMLElement>();
  const limit = createLimiter(MAX_CONCURRENCY);
  let active = true;
  const disconnect = observePdfTextLayers((layer) => {
    if (seen.has(layer)) return;
    seen.add(layer);
    const text = (layer.innerText || layer.textContent || "").trim().replace(/\s+/g, " ");
    if (text.length < 4) return;
    void limit(async () => {
      if (!active) return;
      try {
        const result = await send("translate:request", {
          text, from: "auto", to: settings.targetLang || "zh-CN", mode: "quick",
          providerId: settings.immersiveDefaultEngine || settings.primaryProvider,
        });
        if (active) renderOverlay(layer, result.translatedText);
      } catch (error) {
        if (active) renderOverlay(layer, `[翻译失败: ${(error as Error).message}]`, true);
      }
    });
  });
  stopSession = () => {
    active = false;
    disconnect();
  };
}

export function disablePdfMode(): void {
  if (!stopSession) return;
  stopSession();
  stopSession = null;
  document.querySelectorAll("[data-polyglot-pdf-translation]").forEach((el) => el.remove());
}

function renderOverlay(layer: HTMLElement, text: string, isError = false): void {
  const overlay = document.createElement("div");
  overlay.setAttribute("data-polyglot-pdf-translation", "true");
  overlay.classList.add("polyglot-immersive-ignore");
  overlay.style.cssText = [
    "margin-top: 6px",
    "padding: 6px 8px",
    `border-left: 3px solid rgba(96,165,250,${isError ? "0.45" : "0.85"})`,
    "background: rgba(15,23,42,0.65)",
    "color: #e2e8f0",
    "border-radius: 0 8px 8px 0",
    "font-size: 13px",
    "line-height: 1.55",
    "white-space: pre-wrap",
    "word-break: break-word",
    "pointer-events: none",
  ].join(";");
  overlay.textContent = text;
  layer.after(overlay);
}
