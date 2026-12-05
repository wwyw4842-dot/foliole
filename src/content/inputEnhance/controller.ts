import { abortPort, disconnectPort } from "../stream-port";
import { mapChromeRuntimeError } from "@shared/chrome-runtime-error";
import type { Settings, TranslationRequest } from "@shared/types";

interface InputState {
  enabled: boolean;
  settings: Settings | null;
  targetElement: HTMLElement | null;
  toolbar: HTMLDivElement | null;
  activePort: chrome.runtime.Port | null;
  toolbarExpanded: boolean;
  undoText: string | null;
  undoTimer: number | null;
  rafReposition: number | null;
  observer: IntersectionObserver | null;
  targetVisible: boolean;
  generation: number;
  blurTimer: number | null;
  streamSnapshot: { target: HTMLElement; originalText: string; lastAppliedText: string } | null;
  applyingText: boolean;
}

const state: InputState = {
  enabled: false,
  settings: null,
  targetElement: null,
  toolbar: null,
  activePort: null,
  toolbarExpanded: false,
  undoText: null,
  undoTimer: null,
  rafReposition: null,
  observer: null,
  targetVisible: true,
  generation: 0,
  blurTimer: null,
  streamSnapshot: null,
  applyingText: false,
};

const ACTIONS = [
  {
    label: "润色",
    prompt:
      "Polish the following text to be more natural and fluent while preserving its meaning. Return ONLY the polished text.",
  },
  {
    label: "纠错",
    prompt:
      "Fix grammar, spelling and punctuation in the following text. Return ONLY the corrected text.",
  },
  {
    label: "→ EN",
    prompt:
      "Translate the following text to natural idiomatic English. Return ONLY the translation.",
  },
  { label: "→ 中文", prompt: "把下面文本翻译成地道的简体中文。只返回译文。" },
  {
    label: "扩写",
    prompt:
      "Expand the following text by adding more detail and examples while keeping the original language and tone.",
  },
  {
    label: "精简",
    prompt:
      "Rewrite the following text in fewer words, keeping the original language and essential meaning.",
  },
];

export function enableInputEnhance(settings: Settings): void {
  if (state.enabled) return;
  state.enabled = true;
  state.settings = settings;
  document.addEventListener("focusin", onFocusIn, true);
  document.addEventListener("focusout", onFocusOut, true);
  document.addEventListener("input", onInput, true);
}

export function disableInputEnhance(): void {
  if (!state.enabled) return;
  state.enabled = false;
  clearBlurTimer();
  cancelActivePort();
  document.removeEventListener("focusin", onFocusIn, true);
  document.removeEventListener("focusout", onFocusOut, true);
  document.removeEventListener("input", onInput, true);
  detachRepositionListeners();
  detachVisibilityObserver();
  clearUndo();
  removeToolbar();
  state.targetElement = null;
  state.toolbarExpanded = false;
}

function isEditable(element: EventTarget | null): element is HTMLElement {
  if (!(element instanceof HTMLElement)) return false;
  if (element instanceof HTMLInputElement) {
    return ["text", "search", "email", "url"].includes(element.type);
  }
  if (element instanceof HTMLTextAreaElement) return true;
  return element.isContentEditable;
}

function onFocusIn(event: FocusEvent): void {
  if (!isEditable(event.target)) return;
  clearBlurTimer();
  if (state.targetElement !== event.target) {
    cancelActivePort();
    clearUndo();
  }
  state.targetElement = event.target as HTMLElement;
  state.toolbarExpanded = false;
  state.targetVisible = true;
  showToolbar();
  attachRepositionListeners();
  attachVisibilityObserver(state.targetElement);
}

function onFocusOut(event: FocusEvent): void {
  if (!state.targetElement) return;
  const related = event.relatedTarget;
  if (related instanceof HTMLElement && state.toolbar?.contains(related)) return;
  const target = state.targetElement;
  clearBlurTimer();
  state.blurTimer = window.setTimeout(() => {
    state.blurTimer = null;
    if (state.targetElement !== target) return;
    if (!document.activeElement || !isEditable(document.activeElement)) {
      cancelActivePort();
      removeToolbar();
      detachRepositionListeners();
      detachVisibilityObserver();
      state.toolbarExpanded = false;
      state.targetElement = null;
    }
  }, 120);
}

function clearBlurTimer(): void {
  if (state.blurTimer !== null) window.clearTimeout(state.blurTimer);
  state.blurTimer = null;
}

function onInput(event: Event): void {
  if (state.applyingText || event.target !== state.targetElement) return;
  cancelActivePort(false);
  clearUndo();
}

function baseToolbarStyles(rect: DOMRect): string {
  const top = Math.max(8, rect.bottom + window.scrollY + 6);
  const left = Math.max(8, rect.left + window.scrollX);
  return [
    "position: absolute",
    `top: ${top}px`,
    `left: ${left}px`,
    "z-index: 2147483646",
    "display: flex",
    "flex-wrap: wrap",
    "align-items: center",
    "gap: 6px",
    "padding: 6px 8px",
    "background: rgba(15,23,42,0.96)",
    "border: 1px solid rgba(96,165,250,0.3)",
    "border-radius: 999px",
    "font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    "font-size: 12px",
    "color: #e2e8f0",
    "box-shadow: 0 10px 30px -12px rgba(15,23,42,0.5)",
    "backdrop-filter: blur(6px)",
  ].join(";");
}

function toolbarButton(label: string, onClick: () => void, styles = "", hover = false): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = label;
  btn.style.cssText = "background: transparent; border: 0; color: inherit; cursor: pointer; font: inherit; padding: 3px 8px; border-radius: 999px;" + styles;
  btn.addEventListener("mousedown", (event) => event.preventDefault());
  btn.addEventListener("click", onClick);
  if (hover) {
    btn.addEventListener("mouseenter", () => (btn.style.background = "rgba(96,165,250,0.15)"));
    btn.addEventListener("mouseleave", () => (btn.style.background = "transparent"));
  }
  return btn;
}

function attachUndoButton(toolbar: HTMLElement): void {
  if (!state.undoText) return;
  const undo = toolbarButton("撤销", () => {
    if (!state.targetElement || !state.undoText) return;
    replaceText(state.targetElement, state.undoText);
    clearUndo();
    showToolbar();
  }, "background: rgba(248,113,113,0.12); border: 1px solid rgba(248,113,113,0.35); color: #fecaca;");
  undo.title = "恢复到改写前文本（5 秒内有效）";
  toolbar.appendChild(undo);
}

function showToolbar(): void {
  if (!state.targetElement || !state.settings) return;
  removeToolbar();
  const toolbar = document.createElement("div");
  toolbar.className = "polyglot-immersive-ignore";
  toolbar.setAttribute("data-polyglot-input-toolbar", "true");
  const rect = state.targetElement.getBoundingClientRect();
  toolbar.style.cssText = baseToolbarStyles(rect);

  const autoExpand = Boolean(state.settings.inputEnhanceAutoExpandToolbar);
  const expanded = autoExpand || state.toolbarExpanded;
  state.toolbarExpanded = expanded;
  if (expanded) {
    for (const action of ACTIONS) {
      toolbar.appendChild(toolbarButton(action.label, () => void runAction(action.prompt), "", true));
    }
    attachUndoButton(toolbar);
  }
  if (!autoExpand) {
    const toggle = toolbarButton(expanded ? "收起" : "✨ 快捷", () => {
      state.toolbarExpanded = !expanded;
      showToolbar();
    }, expanded ? "color: rgba(148,163,184,0.95); font-size: 11px;" : "padding: 3px 10px;", !expanded);
    toggle.title = expanded ? "收起到小按钮" : "展开润色、纠错、翻译等快捷操作";
    if (!expanded) toggle.setAttribute("aria-expanded", "false");
    toolbar.appendChild(toggle);
  }

  document.body.appendChild(toolbar);
  state.toolbar = toolbar;
}

/** 设置变更时同步（例如切换「自动展开」） */
export function updateInputEnhanceSettings(next: Settings): void {
  if (!state.enabled) return;
  state.settings = next;
  if (state.targetElement && document.activeElement === state.targetElement) {
    showToolbar();
  }
}

function removeToolbar(): void {
  state.toolbar?.remove();
  state.toolbar = null;
}

function clearUndo(): void {
  if (state.undoTimer) {
    window.clearTimeout(state.undoTimer);
    state.undoTimer = null;
  }
  state.undoText = null;
}

function setUndo(text: string): void {
  clearUndo();
  state.undoText = text;
  state.undoTimer = window.setTimeout(() => {
    clearUndo();
    if (state.toolbar) showToolbar();
  }, 5000);
}

function requestReposition(): void {
  if (state.rafReposition) return;
  state.rafReposition = window.requestAnimationFrame(() => {
    state.rafReposition = null;
    repositionToolbar();
  });
}

function repositionToolbar(): void {
  if (!state.toolbar || !state.targetElement) return;
  const rect = state.targetElement.getBoundingClientRect();
  if (!state.targetVisible || rect.bottom <= 0 || rect.right <= 0 ||
      rect.top >= window.innerHeight || rect.left >= window.innerWidth) {
    state.toolbar.style.display = "none";
    return;
  }
  state.toolbar.style.display = "flex";
  const top = Math.max(8, rect.bottom + window.scrollY + 6);
  const left = Math.max(8, rect.left + window.scrollX);
  state.toolbar.style.top = `${top}px`;
  state.toolbar.style.left = `${left}px`;
}

function attachVisibilityObserver(target: HTMLElement): void {
  detachVisibilityObserver();
  if (typeof IntersectionObserver === "undefined") return;
  state.observer = new IntersectionObserver(
    (entries) => {
      const first = entries[0];
      state.targetVisible = Boolean(first?.isIntersecting);
      requestReposition();
    },
    { threshold: 0.01 }
  );
  state.observer.observe(target);
}

function detachVisibilityObserver(): void {
  state.observer?.disconnect();
  state.observer = null;
  state.targetVisible = true;
}

function attachRepositionListeners(): void {
  window.addEventListener("scroll", requestReposition, true);
  window.addEventListener("resize", requestReposition);
}

function detachRepositionListeners(): void {
  window.removeEventListener("scroll", requestReposition, true);
  window.removeEventListener("resize", requestReposition);
  if (state.rafReposition) {
    window.cancelAnimationFrame(state.rafReposition);
    state.rafReposition = null;
  }
}

async function runAction(prompt: string): Promise<void> {
  if (!state.targetElement || !state.settings) return;
  const target = state.targetElement;
  cancelActivePort();
  const current = getText(target);
  if (!current.trim()) return;

  const requestGeneration = state.generation;

  let port: chrome.runtime.Port;
  try {
    port = chrome.runtime.connect({ name: "polyglot-stream" });
  } catch (error) {
    console.warn("[polyglot] input enhance connect failed", mapChromeRuntimeError(error));
    return;
  }
  state.activePort = port;
  state.streamSnapshot = { target, originalText: current, lastAppliedText: current };
  let finished = false;
  const closePort = (): void => {
    if (state.activePort === port) {
      state.activePort = null;
      state.streamSnapshot = null;
    }
    disconnectPort(port);
  };

  port.onMessage.addListener((message: { type: string; payload?: unknown }) => {
    if (
      requestGeneration !== state.generation ||
      state.activePort !== port ||
      state.targetElement !== target
    )
      return;
    if (state.streamSnapshot && getText(target) !== state.streamSnapshot.lastAppliedText) {
      cancelActivePort(false);
      clearUndo();
      return;
    }
    if (message.type === "chunk") {
      const chunk = message.payload as { translatedText?: string };
      if (chunk.translatedText) {
        if (state.streamSnapshot) state.streamSnapshot.lastAppliedText = chunk.translatedText;
        replaceText(target, chunk.translatedText);
      }
    } else if (message.type === "done") {
      finished = true;
      const result = message.payload as { translatedText?: string };
      if (result?.translatedText) {
        replaceText(target, result.translatedText);
        setUndo(current);
        state.toolbarExpanded = true;
        showToolbar();
      }
      closePort();
    } else if (message.type === "error") {
      finished = true;
      replaceText(target, current);
      closePort();
    }
  });
  port.onDisconnect.addListener(() => {
    if (
      requestGeneration !== state.generation ||
      state.activePort !== port ||
      state.targetElement !== target
    )
      return;
    if (state.activePort === port) state.activePort = null;
    if (!finished) {
      restoreUnfinishedStream();
    }
    state.streamSnapshot = null;
  });

  const payload: TranslationRequest = {
    text: `${prompt}\n\n${current}`,
    from: "auto",
    to: "auto",
    mode: "quick",
    providerId: state.settings.deepProvider,
  };
  try {
    port.postMessage({ type: "translate:stream", payload });
  } catch (error) {
    finished = true;
    console.warn("[polyglot] input enhance post failed", mapChromeRuntimeError(error));
    replaceText(target, current);
    closePort();
  }
}

function cancelActivePort(restore = true): void {
  state.generation += 1;
  if (restore) restoreUnfinishedStream();
  state.streamSnapshot = null;
  const port = state.activePort;
  state.activePort = null;
  if (!port) return;
  abortPort(port);
}

function restoreUnfinishedStream(): void {
  const snapshot = state.streamSnapshot;
  if (
    snapshot &&
    getText(snapshot.target) === snapshot.lastAppliedText &&
    snapshot.lastAppliedText !== snapshot.originalText
  )
    replaceText(snapshot.target, snapshot.originalText);
}

function getText(element: HTMLElement): string {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    return element.value;
  }
  return element.innerText;
}

function replaceText(element: HTMLElement, text: string): void {
  state.applyingText = true;
  try {
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      element.value = text;
      element.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    if (element.isContentEditable) {
      element.textContent = text;
      element.dispatchEvent(new InputEvent("input", { bubbles: true, data: text }));
    }
  } finally {
    state.applyingText = false;
  }
}
