/// <reference types="chrome" />
import { getPagePreferences } from "@shared/storage/preferences";
import { debounce } from "@shared/utils";
import { DEFAULT_SETTINGS, type Settings } from "@shared/types";
import { disableImmersive, enableImmersive, isImmersiveActive } from "./immersive/controller";
import { disablePdfMode, enablePdfMode } from "./pdf/pdf-hook";
import { isPdfPage } from "./pdf/pdf-detector";
import {
  disableInputEnhance,
  enableInputEnhance,
  updateInputEnhanceSettings,
} from "./inputEnhance/controller";
import { disableVocabHighlight, enableVocabHighlight } from "./vocabHighlight/highlighter";
import { createBubbleController } from "./controllers/bubble";
import { createSelectionController, type SelectionController } from "./controllers/selection";
import { createShortcutsController } from "./controllers/shortcuts";

const STATE_KEY = "__polyglot_injected__";
interface WindowWithFlag extends Window {
  [STATE_KEY]?: boolean | (() => void);
}
declare const window: WindowWithFlag;

if (typeof window[STATE_KEY] === "function") {
  try {
    window[STATE_KEY]();
  } catch {
    // ignore stale cleanup error
  }
}
let settings: Settings | null = null;
let disposed = false;
let detachMounted: (() => void) | undefined;
// Register before the asynchronous settings read so a new injection supersedes this one immediately.
window[STATE_KEY] = () => {
  if (disposed) return;
  disposed = true;
  detachMounted?.();
};
void bootstrap();

async function bootstrap(): Promise<void> {
  try {
    settings = await getPagePreferences();
  } catch (error) {
    console.warn("[polyglot] get settings failed", error);
    settings = DEFAULT_SETTINGS;
  }
  if (disposed || isWhitelisted(settings.whitelist || [])) return;

  // eslint-disable-next-line prefer-const
  let selectionController: SelectionController;
  const bubbleController = createBubbleController({
    getSettings,
    setSettings,
    saveVocabulary: (text) => selectionController.saveVocabulary(text),
    translateDeep: (text) => selectionController.translateDeep(text),
    cancelDeep: () => selectionController.cancelDeep(),
    retryLast: () => selectionController.retryLast(),
  });

  selectionController = createSelectionController({
    getSettings,
    setSettings,
    host: bubbleController.host,
    isWhitelisted: isCurrentPageWhitelisted,
    showCard: bubbleController.showCard,
  });

  installFeatureControllers(settings);

  if (settings.theme && settings.theme !== "system") {
    bubbleController.host.setTheme(settings.theme);
  }

  const checkAfterSelection = debounce(selectionController.handleSelection, 90);
  let prepared = false;
  function runCheck() {
    // Read the renderer during the existing debounce when a selection starts.
    if (!prepared && settings?.triggerMode === "selection" &&
        window.getSelection()?.isCollapsed === false && !isCurrentPageWhitelisted()) {
      prepared = true;
      bubbleController.host.prepare();
    }
    checkAfterSelection();
  }
  document.addEventListener("mouseup", runCheck);
  document.addEventListener("selectionchange", runCheck);
  document.addEventListener("mousedown", bubbleController.handleGlobalMouseDown, true);
  runCheck();

  const detachShortcuts = createShortcutsController({
    getSettings,
    setSettings,
    host: bubbleController.host,
    setAltKeyDown: selectionController.setAltKeyDown,
    translate: selectionController.translate,
    translateDeep: selectionController.translateDeep,
    cancelDeep: selectionController.cancelDeep,
    saveVocabulary: selectionController.saveVocabulary,
    toggleImmersive,
    isWhitelisted: isCurrentPageWhitelisted,
    showCard: bubbleController.showCard,
  }).attach();

  const onStorageChanged = (
    changes: { [key: string]: chrome.storage.StorageChange },
    area: string
  ) => {
    if ((area !== "sync" && area !== "local") || !changes.settings) return;
    const prev = settings;
    settings = { ...(settings as Settings), ...(changes.settings.newValue as Settings) };
    if (isCurrentPageWhitelisted()) {
      bubbleController.hideForWhitelist();
    }
    if (prev?.pdfEnabled !== settings.pdfEnabled) applyPdfMode(settings);
    if (prev?.vocabHighlightEnabled !== settings.vocabHighlightEnabled) {
      if (settings.vocabHighlightEnabled) {
        void enableVocabHighlight();
      } else {
        disableVocabHighlight();
      }
    }
    if (settings.inputEnhanceEnabled) {
      if (!prev?.inputEnhanceEnabled) enableInputEnhance(settings);
      else updateInputEnhanceSettings(settings);
    } else if (prev?.inputEnhanceEnabled) {
      disableInputEnhance();
    }
    if (settings.theme) {
      bubbleController.host.setTheme(settings.theme);
    }
  };

  chrome.storage.onChanged.addListener(onStorageChanged);

  detachMounted = () => {
    bubbleController.host.dispose();
    disablePdfMode();
    document.removeEventListener("mouseup", runCheck);
    document.removeEventListener("selectionchange", runCheck);
    document.removeEventListener("mousedown", bubbleController.handleGlobalMouseDown, true);
    detachShortcuts();
    try {
      chrome.storage.onChanged.removeListener(onStorageChanged);
    } catch {
      // ignore invalidated context
    }
  };
}

function applyPdfMode(currentSettings: Settings): void {
  if (!currentSettings.pdfEnabled) {
    disablePdfMode();
  } else if (!isCurrentPageWhitelisted() && isPdfPage()) {
    try {
      enablePdfMode(currentSettings);
    } catch (error) {
      console.warn("[polyglot] pdf hook failed", error);
    }
  }
}

function installFeatureControllers(currentSettings: Settings): void {
  applyPdfMode(currentSettings);

  if (currentSettings.inputEnhanceEnabled) {
    try {
      enableInputEnhance(currentSettings);
    } catch (error) {
      console.warn("[polyglot] input enhance failed", error);
    }
  }

  if (currentSettings.vocabHighlightEnabled !== false) {
    void enableVocabHighlight();
  }
}

async function toggleImmersive(force?: boolean): Promise<void> {
  if (!settings) return;
  const target = force ?? !isImmersiveActive();
  if (target) {
    await enableImmersive(settings);
  } else {
    disableImmersive();
  }
}

function getSettings(): Settings | null {
  return settings;
}

function setSettings(next: Settings): void {
  settings = next;
}

function isCurrentPageWhitelisted(): boolean {
  return isWhitelisted(settings?.whitelist || []);
}

function isWhitelisted(whitelist: string[]): boolean {
  const hostName = location.hostname.toLowerCase();
  const href = location.href;
  return whitelist.some((entry) => {
    const raw = String(entry || "").trim();
    if (!raw) return false;
    if (raw.includes("://")) {
      return href === raw;
    }
    const domain = raw.toLowerCase();
    return hostName === domain || hostName.endsWith(`.${domain}`);
  });
}
