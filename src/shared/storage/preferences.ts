import { DEFAULT_SETTINGS, type Settings } from "../types";

export const SETTINGS_KEY = "settings";

export type StoredSettings = Partial<Settings> & { apiKey?: string; apiUser?: string };

export function separatePreferences({ apiKey, apiUser, credentials, ...preferences }: StoredSettings) {
  return { preferences, credentials, apiKey, apiUser };
}

// Both extension pages and the worker resolve v0, synced and local preferences identically.
export async function readStoredPreferences(localKeys: string | string[] = SETTINGS_KEY) {
  const sync = await chrome.storage.sync.get(SETTINGS_KEY).catch(() => ({}) as Record<string, unknown>);
  const local = await chrome.storage.local.get(localKeys);
  const synced = sync[SETTINGS_KEY] as StoredSettings | undefined;
  const cached = local[SETTINGS_KEY] as StoredSettings | undefined;
  const source = separatePreferences(synced ?? cached ?? {});
  const settings: Settings = { ...DEFAULT_SETTINGS, ...source.preferences };
  if (!settings.migratedTo && cached) {
    // v0 kept these particular preferences locally, including on devices with synced settings.
    settings.triggerMode = cached.triggerMode ?? settings.triggerMode;
    settings.autoRead = Boolean(cached.autoRead);
    settings.fontSize = cached.fontSize ?? settings.fontSize;
    settings.bubbleOpacity = cached.bubbleOpacity ?? settings.bubbleOpacity;
    settings.whitelist = Array.isArray(cached.whitelist) ? cached.whitelist : [];
    settings.sourceLang = cached.sourceLang ?? settings.sourceLang;
    settings.targetLang = cached.targetLang ?? settings.targetLang;
  }
  return { settings, source, synced, cached, local };
}

export async function getPagePreferences(): Promise<Settings> {
  return (await readStoredPreferences()).settings;
}
