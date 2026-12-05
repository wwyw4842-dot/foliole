// @vitest-environment node
import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

function storageArea(seed: Record<string, unknown> = {}) {
  const data = structuredClone(seed);
  return {
    data,
    get: vi.fn(async (keys: string | string[]) => Object.fromEntries(
      (Array.isArray(keys) ? keys : [keys]).filter((key) => key in data)
        .map((key) => [key, structuredClone(data[key])])
    )),
    set: vi.fn(async (patch: Record<string, unknown>) => {
      Object.assign(data, structuredClone(patch));
    }),
  };
}

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

it("stores a paired Folio token only as local AES-GCM ciphertext and recovers it after restart", async () => {
  const local = storageArea(), sync = storageArea();
  const id = "a".repeat(32);
  vi.stubGlobal("chrome", { storage: { local, sync }, runtime: { id } });
  const { saveFolioPairingCode } = await import("../src/shared/storage/folio-pairing");
  const token = "fixture-only-folio-pairing-token";
  await saveFolioPairingCode(`foliole1.${id}.${token}`);
  expect(sync.data.settings).not.toHaveProperty("credentials");
  expect(sync.data).not.toHaveProperty("__poly_master_key");
  expect(JSON.stringify(sync.set.mock.calls)).not.toContain(token);
  expect(JSON.stringify(local.data)).not.toContain(token);

  const stored = local.data.credentials as { folio: { apiKey: string } };
  expect(stored.folio.apiKey).toMatch(/^enc:/);
  const raw = Buffer.from(stored.folio.apiKey.slice(4), "base64");
  const key = await crypto.subtle.importKey("raw",
    Buffer.from(local.data.__poly_master_key as string, "base64"), "AES-GCM", false, ["decrypt"]);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: raw.subarray(0, 12) }, key, raw.subarray(12));
  expect(new TextDecoder().decode(decrypted)).toBe(token);

  vi.resetModules();
  const { getFolioAuthToken } = await import("../src/shared/storage/folio-pairing");
  expect(await getFolioAuthToken()).toBe(token);
});

it("migrates v0 MyMemory credentials without ever sending them to Chrome Sync", async () => {
  const legacy = { apiKey: "fixture-only-v0-key", apiUser: "fixture@example.invalid", fontSize: 19 };
  const local = storageArea({ settings: legacy }), sync = storageArea({ settings: { fontSize: 16 } });
  vi.stubGlobal("chrome", { storage: { local, sync } });
  const { initializeSettings, getSettings } = await import("../src/shared/storage/settings");

  await initializeSettings();
  expect((await getSettings()).credentials.mymemory).toMatchObject({ apiKey: legacy.apiKey, apiUser: legacy.apiUser });
  expect((await getSettings()).fontSize).toBe(19);
  for (const value of [legacy.apiKey, legacy.apiUser]) {
    expect(JSON.stringify(sync.set.mock.calls)).not.toContain(value);
    expect(JSON.stringify(local.data)).not.toContain(value);
  }
});

it("scrubs previously migrated preferences without resurrecting a removed credential", async () => {
  const stale = { apiKey: "fixture-only-stale-key", apiUser: "user@example.invalid" };
  const local = storageArea({ settings: stale, credentials: {} });
  const sync = storageArea({ settings: { ...stale, migratedTo: "1.0.0", fontSize: 21 } });
  vi.stubGlobal("chrome", { storage: { local, sync } });
  const { initializeSettings, getSettings } = await import("../src/shared/storage/settings");

  await initializeSettings();
  await initializeSettings();
  expect(await getSettings()).toMatchObject({ fontSize: 21, credentials: {} });
  for (const area of [local, sync]) {
    expect(area.data.settings).not.toHaveProperty("apiKey");
    expect(area.data.settings).not.toHaveProperty("apiUser");
  }
});

it("keeps the v0 source intact if local encryption storage cannot be written", async () => {
  const legacy = { apiKey: "fixture-only-retry-key", fontSize: 18 };
  const local = storageArea({ settings: legacy }), sync = storageArea();
  vi.stubGlobal("chrome", { storage: { local, sync } });
  local.set.mockImplementation(async (patch) => {
    if ("credentials" in patch) throw new Error("fixture storage failure");
    Object.assign(local.data, structuredClone(patch));
  });
  const { initializeSettings } = await import("../src/shared/storage/settings");

  await expect(initializeSettings()).rejects.toThrow("fixture storage failure");
  expect(local.data.settings).toEqual(legacy);
  expect(sync.set).not.toHaveBeenCalled();
});
