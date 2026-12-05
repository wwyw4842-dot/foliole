import type { MessageRouter } from "@shared/messaging";
import { getSettings, updateSettings } from "@shared/storage/settings";
import { translationCache } from "@providers/cache";
import { getProvider } from "@providers/registry";
import { isAsyncIterable, type TranslationProvider } from "@providers/types";
import { mergeLlmCredentials } from "@shared/llm-credentials";
import { ProviderError } from "@shared/provider-error";
import type { TranslationResult } from "@shared/types";

export function registerSettingsHandlers(router: MessageRouter): void {
  router.on("settings:get", getSettings);
  router.on("settings:update", async (payload) => {
    const next = await updateSettings(payload);
    translationCache.clear();
    return next;
  });

  router.on("provider:configure", async ({ providerId, patch }) => {
    if (!getProvider(providerId)) throw new Error("请选择列表中的翻译服务。");
    const next = await updateSettings(({ credentials }) => ({
      credentials: { ...credentials, [providerId]: { ...credentials[providerId], ...patch } },
    }));
    translationCache.clear();
    return next;
  });

  router.on("provider:test", async ({ providerId }) => {
    const provider = getProvider(providerId);
    if (!provider) return { ok: false, message: "请选择列表中的翻译服务。" };
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error("Connection test timed out"));
      }, 20_000);
    });
    try {
      const hasTranslation = await Promise.race([probeTranslation(provider, controller.signal), deadline]);
      return hasTranslation
        ? { ok: true, message: "已收到测试译文" }
        : { ok: false, message: "服务返回空译文，请检查模型或服务地址。" };
    } catch (error) {
      const message = controller.signal.aborted
        ? "服务在 20 秒内未响应，请检查地址和网络后重试。"
        : connectionError(error, providerId);
      return { ok: false, message };
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  });
}

async function probeTranslation(provider: TranslationProvider, signal: AbortSignal): Promise<boolean> {
  const settings = await getSettings();
  signal.throwIfAborted();
  const response = await provider.translate(
    { text: "Hello, world.", from: "en", to: "zh-CN", mode: "quick" },
    { credentials: mergeLlmCredentials(provider.id, settings.credentials), connectionTest: true, signal }
  );
  if (!isAsyncIterable<Partial<TranslationResult>>(response)) {
    return !response.isError && !!response.translatedText.trim();
  }
  let text = "";
  for await (const chunk of response) {
    if (chunk.isError) return false;
    if (chunk.translatedText !== undefined) text = chunk.translatedText;
  }
  return !!text.trim();
}

function connectionError(error: unknown, providerId: string): string {
  if (error instanceof ProviderError) {
    if (error.code === "MISSING_CREDENTIALS") return "请先填写并保存 API Key，再测试连接。";
    if (error.code === "AUTHENTICATION_FAILURE" || error.status === 401) {
      return "身份验证失败，请核对 API Key 和账户权限。";
    }
    if (error.status === 403) return "服务拒绝访问，请检查账户权限。";
    if (error.status === 429) return "请求受限，请检查账户额度或稍后重试。";
    if (error.status === 402 || error.status === 456) return "服务额度不足，请检查账户余额和用量。";
    if (providerId === "ollama" && error.status === 404) return "找不到本地模型，请核对模型名称与已安装列表。";
    if (error.status === 404) return "找不到接口或模型，请核对服务地址和模型名称。";
    if (error.status) return `服务返回 HTTP ${error.status}，请检查配置后重试。`;
    if (error.code === "EMPTY_RESULT") return "服务返回空译文，请检查所选服务。";
    if (error.code === "PARSE_ERROR" || error.code === "RESPONSE_BODY_UNAVAILABLE") {
      return "无法读取服务响应，请检查服务地址是否与所选接口兼容。";
    }
  }
  return providerId === "ollama"
    ? "无法连接 Ollama，请确认本地服务已启动并检查地址。"
    : "无法完成测试，请检查服务地址和网络后重试。";
}
