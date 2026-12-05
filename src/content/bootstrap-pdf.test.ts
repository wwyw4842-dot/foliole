import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, type Settings } from "@shared/types";

// The bubble UI is independent of PDF overlays; run the actual bootstrap, storage
// subscription, request transport, MutationObserver and PDF session here.
vi.mock("./controllers/bubble", () => ({
  createBubbleController: () => ({
    host: { hideTrigger: vi.fn(), setTheme: vi.fn(), dispose: vi.fn() },
    handleGlobalMouseDown: vi.fn(),
    hideForWhitelist: vi.fn(),
  }),
}));

const preferences: Settings = { ...DEFAULT_SETTINGS, vocabHighlightEnabled: false };
const overlays = () => [...document.querySelectorAll("[data-polyglot-pdf-translation]")].map(n => n.textContent);
const injected = window as typeof window & { __polyglot_injected__?: () => void };
type StorageListener = (changes: {settings: {newValue: Partial<Settings>}}, area: string) => void;

function browser(settings: () => Settings | Promise<Settings>, translate: () => string | Promise<string>) {
  const listeners = new Set<StorageListener>();
  vi.stubGlobal("chrome", {
    runtime: {
      id: "test",
      onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
      async sendMessage({ type }: { type: string }) {
        if (type === "translate:request") return { ok: true, data: { translatedText: await translate() } };
        throw new Error("Unexpected message: " + type);
      },
    },
    storage: {
      sync: { get: async () => ({ settings: await settings() }) },
      local: { get: async () => ({}) },
      onChanged: {
      addListener: (fn: StorageListener) => listeners.add(fn),
      removeListener: (fn: StorageListener) => listeners.delete(fn),
      },
    },
  });
  return { listeners, setPdf: (enabled: boolean) => {
    for (const fn of listeners) fn({ settings: { newValue: { pdfEnabled: enabled } } }, "sync");
  }};
}

async function inject() {
  vi.resetModules();
  await import("./bootstrap");
}

afterEach(() => {
  injected.__polyglot_injected__?.();
  delete injected.__polyglot_injected__;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("mounts and unmounts the PDF observer on storage toggles and reprocesses current layers", async () => {
  document.body.innerHTML = '<div class="textLayer">one page</div>';
  const translate = vi.fn(() => "译文");
  const { listeners, setPdf } = browser(() => ({ ...preferences, pdfEnabled: false }), translate);
  await inject();
  await vi.waitFor(() => expect(listeners.size).toBe(1));
  expect(translate).not.toHaveBeenCalled();
  setPdf(true);
  await vi.waitFor(() => expect(overlays()).toEqual(["译文"]));
  setPdf(true);
  setPdf(false);
  expect(overlays()).toEqual([]);
  document.body.insertAdjacentHTML("beforeend", '<div class="textLayer">second page</div>');
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(translate).toHaveBeenCalledTimes(1);
  setPdf(true);
  await vi.waitFor(() => expect(overlays()).toEqual(["译文", "译文"]));
  expect(translate).toHaveBeenCalledTimes(3);
});

it("re-injection retires the old PDF observer, pending reply and storage listener", async () => {
  document.body.innerHTML = '<div class="textLayer">one page</div>';
  let resolveOld!: (value: string) => void;
  const translate = vi.fn<() => Promise<string>>()
    .mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
    .mockResolvedValue("current");
  const { listeners } = browser(() => preferences, translate);
  await inject();
  await vi.waitFor(() => expect(translate).toHaveBeenCalledTimes(1));
  await inject();
  await vi.waitFor(() => expect(overlays()).toEqual(["current"]));
  resolveOld("obsolete");
  document.body.insertAdjacentHTML("beforeend", '<div class="textLayer">second page</div>');
  await vi.waitFor(() => expect(overlays()).toEqual(["current", "current"]));
  expect(listeners.size).toBe(1);
  expect(translate).toHaveBeenCalledTimes(3);
});

it("an older settings reply cannot arm PDF processing after a newer injection mounted", async () => {
  document.body.innerHTML = '<div class="textLayer">one page</div>';
  let resolveOld!: (value: Settings) => void;
  const settings = vi.fn<() => Promise<Settings>>()
    .mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
    .mockResolvedValue({ ...preferences, pdfEnabled: false });
  const translate = vi.fn(() => "obsolete");
  const { listeners } = browser(settings, translate);
  await inject();
  await inject();
  await vi.waitFor(() => expect(listeners.size).toBe(1));
  resolveOld(preferences);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(translate).not.toHaveBeenCalled();
  expect(listeners.size).toBe(1);
});
