import { afterEach, expect, it, vi } from "vitest";
import type { Settings } from "../src/shared/types";

type Stored = Partial<Settings> & { apiKey?: string };
const injected = window as typeof window & { __polyglot_injected__?: () => void };
const host = () => document.getElementById("__polyglot_host__");

async function start(synced: Stored | undefined, local: Stored | undefined) {
  // A response may be delayed throughout cold startup. Only Chrome's storage APIs are ready.
  const sendMessage = vi.fn(() => new Promise<never>(() => {}));
  function area(settings: Stored | undefined) {
    return { get: vi.fn(async (keys: string | string[]) => {
      expect([keys].flat()).toEqual(["settings"]);
      return settings === undefined ? {} : { settings };
    }) };
  }
  const sync = area(synced);
  const cached = area(local);
  const listener = () => ({ addListener: vi.fn(), removeListener: vi.fn() });
  vi.stubGlobal("chrome", {
    storage: { sync, local: cached, onChanged: listener() },
    runtime: { id: "test", sendMessage, onMessage: listener() },
  });
  vi.resetModules();
  const crypto = await import("../src/shared/storage/crypto");
  const decrypt = vi.spyOn(crypto, "decryptString");
  await import("../src/content/bootstrap");
  await vi.waitFor(() => expect(cached.get).toHaveBeenCalled());
  await new Promise(resolve => setTimeout(resolve, 0));
  for (const { get } of [sync, cached]) {
    expect(get).toHaveBeenCalled();
    for (const [keys] of get.mock.calls) expect([keys].flat()).toEqual(["settings"]);
  }
  expect(decrypt).not.toHaveBeenCalled();
  expect(sendMessage).not.toHaveBeenCalled();
}

afterEach(() => {
  injected.__polyglot_injected__?.();
  delete injected.__polyglot_injected__;
  host()?.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const enabled: Stored = { pdfEnabled: false, vocabHighlightEnabled: false, theme: "dark" };
const inlineCredential = { openai: { apiKey: "enc:fixture-only" } };

it("mounts the real themed host from synced preferences while the worker cannot answer", async () => {
  await start({ ...enabled, migratedTo: "1.0.0" }, { theme: "light", whitelist: [location.hostname] });
  expect(host()?.dataset.polyTheme).toBe("dark");
  expect(host()?.shadowRoot?.querySelector(".poly-root")).toBeInstanceOf(HTMLElement);
});

it("mounts from local v0 preferences with inline credentials and an empty sync store", async () => {
  await start(undefined, { ...enabled, credentials: inlineCredential });
  expect(host()?.dataset.polyTheme).toBe("dark");
  expect(host()?.shadowRoot?.querySelector(".poly-root")).toBeInstanceOf(HTMLElement);
});

it("respects the exact page URL in migrated sync preferences even if the cached whitelist is empty", async () => {
  await start({ ...enabled, migratedTo: "1.0.0", whitelist: [location.href] }, { whitelist: [] });
  expect(host()).toBeNull();
});

it("respects a local v0 domain exclusion even with saved sync preferences", async () => {
  await start({ ...enabled, whitelist: [] }, { whitelist: [location.hostname], credentials: inlineCredential });
  expect(host()).toBeNull();
});
