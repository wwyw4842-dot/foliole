// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MessageResponse, Settings } from "../src/shared/types";

function storageArea(initial: Record<string, unknown> = {}) {
  const data = structuredClone(initial);
  return {
    data,
    remove: async (key: string) => { delete data[key]; },
    get: async (keys: string | string[]) => Object.fromEntries(
      [keys].flat().filter(key => key in data).map(key => [key, structuredClone(data[key])])
    ),
    set: vi.fn(async (changes: Record<string, unknown>) => Object.assign(data, structuredClone(changes))),
  };
}

async function start() {
  const local = storageArea();
  const sync = storageArea({ settings: { migratedTo: "1.0.0" } });
  const addListener = vi.fn();
  vi.stubGlobal("chrome", { storage: { sync, local }, runtime: { onMessage: { addListener } } });
  const { MessageRouter } = await import("../src/shared/messaging");
  const { registerSettingsHandlers } = await import("../src/background/handlers/settings");
  const router = new MessageRouter();
  registerSettingsHandlers(router);
  router.attach();
  const send = <T,>(type: string, payload?: unknown) => new Promise<MessageResponse<T>>(resolve => {
    addListener.mock.calls[0][0]({ type, payload }, {}, resolve);
  });
  const configure = (providerId: string, patch: Record<string, string>) =>
    send<Settings>("provider:configure", { providerId, patch });
  const probe = (providerId: string) =>
    send<{ ok: boolean; message: string }>("provider:test", { providerId });
  return { local, sync, configure, probe, send };
}

beforeEach(() => vi.resetModules());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("merges two editors and a preference write without replacing another service or leaking its keys to sync", async () => {
  const { configure, send, local, sync } = await start();
  const out = await Promise.all([
    configure("deepseek", { apiKey: "fixture-key-a" }),
    configure("deepseek", { apiBase: "https://example.test/v1" }),
    send("settings:update", { theme: "dark" }),
    configure("mimo", { apiKey: "fixture-key-b" }),
  ]);
  expect(out.every(r => r.ok)).toBe(true);
  const current = await send<Settings>("settings:get");
  expect(current.data).toMatchObject({ theme: "dark", credentials: {
    deepseek: { apiKey: "fixture-key-a", apiBase: "https://example.test/v1" },
    mimo: { apiKey: "fixture-key-b" },
  } });
  expect(JSON.stringify(local.data)).not.toContain("fixture-key-");
  expect(JSON.stringify(sync.data)).not.toContain("fixture-key-");
  expect(sync.set).toHaveBeenCalledTimes(1);
});

it("keeps cloud credentials when Folio pairs or disconnects during a cloud edit", async () => {
  const { configure, send } = await start();
  const { saveFolioPairingCode, clearFolioPairing } = await import("../src/shared/storage/folio-pairing");
  const id = "a".repeat(32);
  const token = "fixture-only-pairing-token";
  await Promise.all([
    configure("mimo", { apiKey: "first" }),
    saveFolioPairingCode(`foliole1.${id}.${token}`),
  ]);
  expect((await send<Settings>("settings:get")).data?.credentials).toMatchObject({
    mimo: { apiKey: "first" }, folio: { apiKey: token },
  });
  await Promise.all([configure("mimo", { model: "custom" }), clearFolioPairing()]);
  expect((await send<Settings>("settings:get")).data?.credentials).toEqual({
    mimo: { apiKey: "first", model: "custom" },
  });
});

it("rejects invalid binding data before storage and accepts a new save after a failed write", async () => {
  const { configure, local } = await start();
  for (const [id, patch] of [
    ["unknown", { apiKey: "x" }], ["mimo", { invalid: "x" }], ["openai", { apiBase: "file:///tmp" }],
    ["claude", {}],
  ] as Array<[string, Record<string, string>]>) {
    expect((await configure(id, patch)).ok).toBe(false);
  }
  expect(local.set).not.toHaveBeenCalled();
  local.set.mockRejectedValueOnce(new Error("storage full"));
  expect(await configure("gemini", { model: "first" })).toMatchObject({ ok: false, error: "storage full" });
  expect((await configure("gemini", { model: "second" })).data?.credentials.gemini.model).toBe("second");
});

it("directly checks the Pro model with its effective key, including old overrides and cleared inheritance", async () => {
  const { configure, probe } = await start();
  await configure("deepseek", { apiKey: "fixture-main", apiBase: "https://test.invalid/v1", model: "main-model" });
  await configure("deepseek-reason", { apiKey: "fixture-old", model: "custom-pro" });
  const requests: string[][] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    requests.push([url, new Headers(init.headers).get("Authorization")!, JSON.parse(String(init.body)).model]);
    return new Response('data: {"choices":[{"delta":{"content":"你好"}}]}\n\ndata: [DONE]\n');
  });
  expect((await probe("deepseek-reason")).data?.ok).toBe(true);
  await configure("deepseek-reason", { apiKey: "", model: "" });
  expect((await probe("deepseek-reason")).data?.ok).toBe(true);
  expect(requests).toEqual([
    ["https://test.invalid/v1/chat/completions", "Bearer fixture-old", "custom-pro"],
    ["https://test.invalid/v1/chat/completions", "Bearer fixture-main", "deepseek-v4-pro"],
  ]);
});

it("reports a rejected MyMemory key instead of testing anonymously and uses an email supplied alone", async () => {
  const { configure, probe } = await start();
  await configure("mymemory", { apiKey: "fixture-bad", apiUser: "demo@example.invalid" });
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({
    responseData: { translatedText: "AUTHENTICATION FAILURE" }, responseStatus: 403, responseDetails: "Invalid API KEY",
  })).mockResolvedValueOnce(Response.json({ responseData: { translatedText: "你好" }, responseStatus: 200 }));
  vi.stubGlobal("fetch", fetcher);
  expect((await probe("mymemory")).data).toMatchObject({ ok: false, message: expect.stringContaining("身份验证") });
  expect(fetcher).toHaveBeenCalledTimes(1);
  await configure("mymemory", { apiKey: "" });
  expect((await probe("mymemory")).data?.ok).toBe(true);
  expect(new URL(fetcher.mock.calls[1][0]).searchParams.get("de")).toBe("demo@example.invalid");
});

it("gives a field-specific error without fetching and never exposes response bodies or keys on rate limits", async () => {
  const { configure, probe } = await start();
  const fetcher = vi.fn().mockResolvedValue(new Response("fixture-secret", { status: 429 }));
  vi.stubGlobal("fetch", fetcher);
  expect((await probe("openai")).data).toMatchObject({ ok: false, message: expect.stringContaining("填写并保存 API Key") });
  expect(fetcher).not.toHaveBeenCalled();
  await configure("openai", { apiKey: "fixture-secret" });
  expect((await probe("openai")).data).toEqual({ ok: false, message: "请求受限，请检查账户额度或稍后重试。" });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("releases a hanging probe and aborts its request when the 20-second deadline expires", async () => {
  const { probe } = await start();
  let started!: (signal: AbortSignal) => void;
  const request = new Promise<AbortSignal>(resolve => { started = resolve; });
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    started(init.signal!);
    return new Promise<Response>(() => {});
  });
  vi.useFakeTimers();
  const pending = probe("google");
  const signal = await request;
  await vi.advanceTimersByTimeAsync(20_000);
  expect(signal.aborted).toBe(true);
  expect((await pending).data).toMatchObject({ ok: false, message: expect.stringContaining("20 秒") });
});
