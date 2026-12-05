import { migrateLegacyLlmCredentials } from "../llm-credentials";
import type { ProviderCredentials, Settings } from "../types";
import { decryptString, encryptString, isEncrypted } from "./crypto";

import { readStoredPreferences, separatePreferences, SETTINGS_KEY, type StoredSettings } from "./preferences";

const CREDENTIALS_KEY = "credentials";
const ENCRYPTED_FIELDS = ["apiKey", "apiUser"] as const;

function containsInlineCredentials(settings: StoredSettings | undefined) {
  return !!settings && ("credentials" in settings || "apiKey" in settings || "apiUser" in settings);
}

async function readSettings() {
  const { settings, source, synced, cached, local } = await readStoredPreferences([SETTINGS_KEY, CREDENTIALS_KEY]);
  const savedCredentials = local[CREDENTIALS_KEY] as ProviderCredentials | undefined;
  const decrypted = await transformCredentials(savedCredentials ?? cached?.credentials ?? source.credentials ?? {}, "decrypt");
  // A dedicated credential store (even an empty one) supersedes stale v0 fields.
  if (!savedCredentials && !decrypted.mymemory) {
    const apiKey = cached?.apiKey ?? source.apiKey;
    const apiUser = cached?.apiUser ?? source.apiUser;
    if (apiKey || apiUser) decrypted.mymemory = { apiKey, apiUser };
  }
  const credentials = migrateLegacyLlmCredentials(decrypted);
  settings.credentials = credentials;
  const cleanLocal = containsInlineCredentials(cached);
  return {
    settings, cleanLocal,
    needsMigration: !settings.migratedTo || cleanLocal || containsInlineCredentials(synced) || credentials !== decrypted,
  };
}

export async function getSettings(): Promise<Settings> {
  return (await readSettings()).settings;
}

async function persistSettings(next: Settings, cleanLocal: boolean) {
  const { preferences } = separatePreferences(next);
  const encryptedCredentials = await transformCredentials(next.credentials, "encrypt");
  // Secure the usable credentials before replacing any legacy copy.
  await chrome.storage.local.set({
    [CREDENTIALS_KEY]: encryptedCredentials,
    ...(cleanLocal ? { [SETTINGS_KEY]: preferences } : {}),
  });
  try {
    await chrome.storage.sync.set({ [SETTINGS_KEY]: preferences });
  } catch (error) {
    console.warn("[polyglot] sync storage failed, fallback to local", error);
    await chrome.storage.local.set({ [SETTINGS_KEY]: preferences });
  }
}

// The extension worker owns writes. Merge patches into the most recently persisted state.
let lastWrite: Promise<void> = Promise.resolve();

function queueWrite(task: () => Promise<Settings>): Promise<Settings> {
  const result = lastWrite.then(task);
  // The caller receives the error. Subsequent saves still get their turn.
  lastWrite = result.then(() => undefined, () => undefined);
  return result;
}

export function updateSettings(
  patch: Partial<Settings> | ((current: Settings) => Partial<Settings>)
): Promise<Settings> {
  return queueWrite(async () => {
    const { settings, cleanLocal, needsMigration } = await readSettings();
    const changed = typeof patch === "function" ? patch(settings) : patch;
    const next = { ...settings, ...changed };
    if (!needsMigration && Object.keys(changed).length === 1 && changed.credentials) {
      await chrome.storage.local.set({ [CREDENTIALS_KEY]: await transformCredentials(next.credentials, "encrypt") });
    } else {
      await persistSettings(next, cleanLocal);
    }
    return next;
  });
}

async function transformCredentials(
  source: ProviderCredentials,
  operation: "encrypt" | "decrypt"
): Promise<ProviderCredentials> {
  const out: ProviderCredentials = {};
  for (const [providerId, record] of Object.entries(source || {})) {
    if (!record) continue;
    const clone = { ...record };
    for (const field of ENCRYPTED_FIELDS) {
      const value = clone[field];
      if (!value) continue;
      if (operation === "encrypt" && !isEncrypted(value)) clone[field] = await encryptString(value);
      if (operation === "decrypt" && isEncrypted(value)) clone[field] = await decryptString(value);
    }
    out[providerId] = clone;
  }
  return out;
}

export function initializeSettings(): Promise<Settings> {
  return queueWrite(async () => {
    const { settings, cleanLocal, needsMigration } = await readSettings();
    if (!needsMigration) return settings;
    const migrated = { ...settings, migratedTo: settings.migratedTo ?? "1.0.0" };
    await persistSettings(migrated, cleanLocal);
    return migrated;
  });
}
