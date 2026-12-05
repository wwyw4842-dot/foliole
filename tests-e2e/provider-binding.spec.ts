import type { Worker } from "@playwright/test";
import { expect, test } from "./fixtures";

type ProbeCall = { endpoint: string; model?: string; acceptedKey?: boolean };
type ProbeState = typeof globalThis & { providerCalls: ProbeCall[] };

const gateway = "https://provider-fixture.invalid/v1";
const fixtureKey = "fixture-binding-key";

async function stubProviderRequests(worker: Worker) {
  await worker.evaluate(({ gateway, fixtureKey }) => {
    const scope = globalThis as ProbeState;
    scope.providerCalls = [];
    scope.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const endpoint = url.origin + url.pathname;
      if (endpoint === gateway + "/chat/completions") {
        const { model } = JSON.parse(String(init?.body)) as { model: string };
        const acceptedKey = new Headers(init?.headers).get("Authorization") === "Bearer " + fixtureKey;
        scope.providerCalls.push({ endpoint, model, acceptedKey });
        if (!acceptedKey) return Response.json({ error: "invalid key" }, { status: 401 });
        const frame = { choices: [{ delta: { content: "已验证的测试译文" } }] };
        return new Response("data: " + JSON.stringify(frame) + "\n\ndata: [DONE]\n\n", {
          headers: { "Content-Type": "text/event-stream" },
        });
      }
      scope.providerCalls.push({ endpoint });
      if (url.hostname === "translate.googleapis.com") {
        return Response.json({ sentences: [{ trans: "备用服务返回的译文" }] });
      }
      throw new Error("Unexpected provider request in fixture: " + endpoint);
    };
  }, { gateway, fixtureKey });
}

test("saves one binding, tests the saved credential and reuses it after reload", async ({
  context, page, extensionId,
}) => {
  const worker = context.serviceWorkers()[0];
  await stubProviderRequests(worker);
  await page.goto(`chrome-extension://${extensionId}/src/options/options.html`);
  const providersNav = page.getByRole("button", { name: /翻译服务/ });
  await providersNav.click();
  const service = page.getByRole("combobox", { name: "配置服务", exact: true });
  const key = page.getByLabel("API Key", { exact: true });
  await service.selectOption("deepseek");
  await expect(key).toHaveAttribute("type", "password");
  await key.fill(fixtureKey);
  await page.getByRole("button", { name: "显示密钥" }).click();
  await expect(key).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "隐藏密钥" }).click();
  await page.getByLabel("服务地址", { exact: true }).fill(gateway);
  await page.getByLabel("模型", { exact: true }).fill("standard-test-model");
  expect(await page.evaluate(async () => (await chrome.storage.local.get("credentials")).credentials?.deepseek))
    .toBeUndefined();
  await page.getByRole("button", { name: "保存并测试" }).click();

  const calls = () => worker.evaluate(() => (globalThis as ProbeState).providerCalls);
  await expect.poll(calls).toEqual([{ endpoint: gateway + "/chat/completions", model: "standard-test-model", acceptedKey: true }]);
  const stored = await page.evaluate(async () => ({
    localKey: (await chrome.storage.local.get("credentials")).credentials.deepseek.apiKey,
    sync: await chrome.storage.sync.get(null),
  }));
  expect(stored.localKey).toMatch(/^enc:/);
  expect(JSON.stringify(stored)).not.toContain(fixtureKey);

  await service.selectOption("deepseek-reason");
  await page.getByRole("button", { name: "测试连接" }).click();
  await expect.poll(calls).toHaveLength(2);
  const aliasCall = (await calls())[1];
  expect(aliasCall).toMatchObject({ endpoint: gateway + "/chat/completions", acceptedKey: true });
  expect(aliasCall.model).toBeTruthy();
  expect(aliasCall.model).not.toBe("standard-test-model");

  await service.selectOption("deepseek");
  await key.fill("fixture-invalid-key");
  await page.getByRole("button", { name: "仅保存" }).click();
  await expect(page.getByRole("button", { name: "测试连接" })).toBeVisible();
  expect(await calls()).toHaveLength(2);
  await page.reload();
  await providersNav.click();
  await service.selectOption("deepseek");
  await expect(key).toHaveValue("fixture-invalid-key");
  await expect(key).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "测试连接" }).click();
  await expect.poll(calls).toHaveLength(3);
  expect((await calls())[2].acceptedKey).toBe(false);
  await expect(page.getByRole("region", { name: "连接服务" }).getByRole("status")).toContainText("身份验证失败");
});

test("persists a named fallback order and uses it when the primary translation fails", async ({
  context, page, extensionId,
}) => {
  const worker = context.serviceWorkers()[0];
  await stubProviderRequests(worker);
  await page.goto(`chrome-extension://${extensionId}/src/options/options.html`);
  await page.getByRole("button", { name: /翻译服务/ }).click();
  const service = page.getByRole("combobox", { name: "配置服务", exact: true });
  await service.selectOption("openai");
  await page.getByLabel("API Key", { exact: true }).fill("fixture-invalid-key");
  await page.getByLabel("服务地址", { exact: true }).fill(gateway);
  await page.getByRole("button", { name: "仅保存" }).click();
  await expect(page.getByRole("button", { name: "测试连接" })).toBeVisible();
  await page.getByRole("combobox", { name: "快速翻译", exact: true }).selectOption("openai");

  const order = page.getByRole("group", { name: "在线备用服务顺序" });
  await order.getByRole("button", { name: /移除.*Google/ }).click();
  await order.getByLabel("添加备用服务").selectOption("google");
  await order.getByRole("button", { name: /上移.*Google/ }).click();
  await order.getByRole("button", { name: /上移.*Google/ }).click();
  await expect(order.getByRole("button", { name: /上移.*Google/ })).toBeDisabled();
  await page.reload();
  await page.getByRole("button", { name: /翻译服务/ }).click();
  await expect(page.getByRole("combobox", { name: "快速翻译", exact: true })).toHaveValue("openai");
  await expect(order.getByRole("button", { name: /上移.*Google/ })).toBeDisabled();
  const result = await page.evaluate(() => chrome.runtime.sendMessage({
    type: "translate:request",
    payload: { mode: "quick", text: "A fallback in a browser.", from: "en", to: "zh-CN" },
  }));
  expect(result).toMatchObject({ ok: true, data: { provider: "google", translatedText: "备用服务返回的译文" } });
  const calls = await worker.evaluate(() => (globalThis as ProbeState).providerCalls);
  expect(calls.map(c => c.endpoint)).toEqual([
    gateway + "/chat/completions", "https://translate.googleapis.com/translate_a/single",
  ]);
});
