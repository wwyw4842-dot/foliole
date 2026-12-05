import { afterEach, expect, it, vi } from "vitest";
import { cloudProvider, type CloudId } from "./cloud";
import { streamChat } from "./chat";
import { isAsyncIterable } from "../types";
import type { TranslationRequest } from "@shared/types";

afterEach(() => vi.unstubAllGlobals());

it.each<[CloudId, string]>([
  ["openai", "gpt-4o-mini"],
  ["deepseek", "deepseek-flash"],
  ["deepseek-reason", "deepseek-v4-pro"],
  ["mimo", "mimo-v2.6-flash"],
  ["mimo-pro", "mimo-v2.6-pro"],
])("%s shares the completion wire contract between translation and chat", async (id, model) => {
  const fetcher = vi.fn(
    async (_url: string, _opts: RequestInit) =>
      new Response('data: {"choices":[{"delta":{"content":"piece"}}]}\n\ndata: [DONE]')
  );
  vi.stubGlobal("fetch", fetcher);
  const ctx = { credentials: { apiKey: "unit-key", apiBase: "https://local.test/v1/" } };
  const req: TranslationRequest = { text: "read", from: "en", to: "zh-CN", mode: "quick" };
  const output = await cloudProvider(id).translate(req, ctx);
  if (!isAsyncIterable(output)) throw Error("expected stream");
  const frames = [];
  for await (const frame of output) frames.push(frame);
  expect(frames.at(-1)).toEqual({ translatedText: "piece", provider: id });
  const chat = [];
  for await (const frame of streamChat(id, [{ role: "user", content: "read" }], ctx))
    chat.push(frame);
  expect(chat).toEqual(["piece"]);
  for (const [i, [url, options]] of fetcher.mock.calls.entries()) {
    expect(url).toBe("https://local.test/v1/chat/completions");
    expect(new Headers(options.headers).get("Authorization")).toBe("Bearer unit-key");
    const body = JSON.parse(String(options.body));
    expect(body).toMatchObject({ model, stream: true });
    if (id === "mimo" || id === "mimo-pro") expect(body).not.toHaveProperty("temperature");
    else expect(body.temperature).toBe(i === 0 ? 0 : 0.4);
  }
});

it("keeps the completed translatedText preview stable while the explanation streams", async () => {
  const fragments = ['{"translated', 'Text":"学', '习"', ',"explanation":"释义"}'];
  const sse = fragments
    .map((content) => "data: " + JSON.stringify({ choices: [{ delta: { content } }] }))
    .join("\n");
  vi.stubGlobal("fetch", async () => new Response(sse));
  const iter = await cloudProvider("openai").translate(
    { from: "en", to: "zh-CN", mode: "deep", text: "study" },
    { credentials: { apiKey: "test" } }
  );
  if (!isAsyncIterable(iter)) throw Error("expected stream");
  const frames = [];
  for await (const frame of iter) frames.push(frame);
  expect(frames.map((f) => f.translatedText)).toEqual(["", "学", "学习", "学习", "学习"]);
  expect(frames.at(-1)?.explanation).toBe("释义");
});

it("keeps a Gemini API key out of the official URL and honors the configured model", async () => {
  const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
    new Response('data: {"candidates":[{"content":{"parts":[{"text":"好"}]}}]}\n'));
  vi.stubGlobal("fetch", fetcher);
  const ctx = { credentials: { apiKey: "fixture-only", model: "selected-model" } };
  for await (const piece of streamChat("gemini", [{ role: "user", content: "Hi" }], ctx))
    expect(piece).toBe("好");
  const [url, init] = fetcher.mock.calls[0];
  expect(url).toMatch(/\/models\/selected-model:streamGenerateContent\?alt=sse$/);
  expect(url).not.toContain("fixture-only");
  expect(new Headers(init.headers).get("x-goog-api-key")).toBe("fixture-only");
});

it("reports an in-stream failure even when the service already sent part of the translation", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(
    'data: {"choices":[{"delta":{"content":"partial"}}]}\n\ndata: {"error":{"code":429}}\n'
  )));
  const run = streamChat("openai", [{ role: "user", content: "Hi" }], { credentials: { apiKey: "fixture-only" } });
  expect((await run.next()).value).toBe("partial");
  await expect(run.next()).rejects.toMatchObject({ status: 429, providerId: "openai" });
});
