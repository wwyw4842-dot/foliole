import { send } from "@shared/messaging-client";

const HIGHLIGHT_CLASS = "polyglot-vocab-mark";
const SKIP_SELECTOR = [
  "script", "style", "noscript", "code", "pre", "textarea", "input", "select", "button",
  "canvas", "svg", "iframe", "mark", "[contenteditable='true']", "[data-polyglot-translation-host]",
  "#__polyglot_host__", `.${HIGHLIGHT_CLASS}`,
].join(",");
const PROCESSED_ATTR = "data-polyglot-highlighted";
const CSS_ID = "__polyglot_highlight_style__";
const CJK_PATTERN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

let enabled = false;
let generation = 0;
let words: string[] = [];
let translations = new Map<string, string>();
let pattern: RegExp | null = null;
let observer: MutationObserver | null = null;
let scannedBody: HTMLElement | null = null;
let scannedMode = "";
let scannedHtmlExcluded = false;
let dirty = true;
let tooltip: HTMLDivElement | null = null;

const STYLE = `
.${HIGHLIGHT_CLASS} {
  color: inherit;
  background: linear-gradient(180deg, transparent 66%, rgba(184, 95, 80, 0.22) 66%);
  border-bottom: 1px solid rgba(184, 95, 80, 0.72);
  cursor: help;
  padding-bottom: 1px;
  transition: background 140ms ease, border-color 140ms ease;
}
.${HIGHLIGHT_CLASS}:hover {
  background: rgba(245, 232, 207, 0.72);
  border-bottom-color: rgba(149, 72, 61, 0.92);
}
.__polyglot_vocab_tooltip__ {
  position: fixed;
  z-index: 2147483646;
  max-width: 320px;
  padding: 8px 10px;
  border-radius: 10px;
  background: rgba(251, 250, 247, 0.98);
  color: #24201e;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  font-size: 12.5px;
  line-height: 1.55;
  pointer-events: none;
  border: 1px solid #ded8cf;
  box-shadow: 0 12px 34px -14px rgba(55, 42, 34, 0.42);
  white-space: pre-wrap;
  opacity: 0;
  transform: translateY(4px);
  transition: opacity 120ms ease, transform 120ms ease;
}
.__polyglot_vocab_tooltip__.visible {
  opacity: 1;
  transform: translateY(0);
}
@media (prefers-reduced-motion: reduce) {
  .${HIGHLIGHT_CLASS},
  .__polyglot_vocab_tooltip__ {
    transition-duration: 0.01ms;
  }
}
`;

export async function enableVocabHighlight(): Promise<void> {
  if (enabled) return;
  enabled = true;
  injectStyle();
  document.addEventListener("mouseover", onHover, true);
  document.addEventListener("mouseout", onLeave, true);
  await refreshVocabHighlight();
}

function clearMarks(): void {
  observer?.disconnect();
  observer = null;
  const parents = new Set<ParentNode>();
  for (const mark of document.querySelectorAll(`.${HIGHLIGHT_CLASS}`)) {
    const parent = mark.parentNode;
    if (!parent) continue;
    // A mark normally contains one Text node. Preserve additional children added by the host.
    while (mark.firstChild !== mark.lastChild) parent.insertBefore(mark.firstChild!, mark);
    if (mark.firstChild) parent.replaceChild(mark.firstChild, mark);
    else parent.removeChild(mark);
    if (parent.firstChild !== parent.lastChild || !parent.firstChild?.nodeValue) parents.add(parent);
  }
  // Merge adjacent page text once per parent, even when a paragraph has hundreds of hits.
  for (const parent of parents) parent.normalize();
  for (const el of document.querySelectorAll(`[${PROCESSED_ATTR}]`)) el.removeAttribute(PROCESSED_ATTR);
}

export function disableVocabHighlight(): void {
  if (!enabled) return;
  enabled = false;
  generation++;
  clearMarks();
  scannedBody = null;
  tooltip?.remove();
  tooltip = null;
  document.removeEventListener("mouseover", onHover, true);
  document.removeEventListener("mouseout", onLeave, true);
}

export async function refreshVocabHighlight(): Promise<void> {
  if (!enabled) return;
  const request = ++generation;
  let nextWords = words;
  try {
    const entries = await send("vocabulary:highlights");
    if (!enabled || request !== generation) return;
    nextWords = [];
    const nextTranslations = new Map<string, string>();
    for (const entry of entries) {
      const word = (entry.word || "").trim();
      const key = word.toLowerCase();
      if (key.length < 2 || nextTranslations.has(key)) continue;
      nextTranslations.set(key, entry.translation || "");
      nextWords.push(word);
    }
    translations = nextTranslations;
  } catch (error) {
    console.warn("[polyglot] load vocab list failed", error);
    if (!enabled || request !== generation) return;
  }
  tooltip?.remove();
  tooltip = null;
  const htmlExcluded = document.documentElement.matches(SKIP_SELECTOR) || document.documentElement.isContentEditable;
  const sameWords = words === nextWords || (words.length === nextWords.length && words.every((word, i) => word === nextWords[i]));
  // Account for mutations queued immediately before a refresh, as well as delivered batches.
  if (sameWords && observer && scannedBody === document.body && scannedMode === document.designMode && scannedHtmlExcluded === htmlExcluded &&
      !dirty && !observer.takeRecords().length) return;

  if (observer) clearMarks();
  if (!sameWords) {
    words = nextWords;
    const latin: string[] = [];
    const cjk: string[] = [];
    for (const word of [...words].sort((a, b) => b.length - a.length)) {
      (CJK_PATTERN.test(word) ? cjk : latin).push(word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    }
    const alternatives = [];
    if (latin.length) alternatives.push(`\\b(?:${latin.join("|")})\\b`);
    if (cjk.length) alternatives.push(`(?:${cjk.join("|")})`);
    pattern = alternatives.length ? new RegExp(alternatives.join("|"), "giu") : null;
  }
  if (!pattern) return;
  scannedBody = document.body;
  scannedMode = document.designMode;
  scannedHtmlExcluded = htmlExcluded;
  processNode(scannedBody, pattern);
  dirty = false;
  observer = new MutationObserver((mutations) => {
    dirty = true;
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (scannedBody?.contains(node) && pattern) processNode(node, pattern);
      }
    }
  });
  observer.observe(scannedBody, {
    subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ["class", "id", "contenteditable", "data-polyglot-translation-host", PROCESSED_ATTR, "data-vocab-key", "data-vocab-word"],
  });
}

function injectStyle(): void {
  if (document.getElementById(CSS_ID)) return;
  const style = document.createElement("style");
  style.id = CSS_ID;
  style.textContent = STYLE;
  document.documentElement.appendChild(style);
}

function processNode(root: Node, matcher: RegExp): void {
  const element = root instanceof Element ? root : root.parentElement;
  if (!element || element.closest(SKIP_SELECTOR) || (element as HTMLElement).isContentEditable) return;
  if (root instanceof Text) {
    markText(root, matcher);
    return;
  }
  if (!(root instanceof Element) || root.hasAttribute(PROCESSED_ATTR)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => node instanceof Element
      ? (node.matches(SKIP_SELECTOR) || (node as HTMLElement).isContentEditable ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP)
      : NodeFilter.FILTER_ACCEPT,
  });
  let text = walker.nextNode() as Text | null;
  while (text) {
    const current = text;
    text = walker.nextNode() as Text | null;
    markText(current, matcher);
  }
  root.setAttribute(PROCESSED_ATTR, "1");
}

function markText(node: Text, matcher: RegExp): void {
  const text = node.data;
  let last = 0;
  let fragment: DocumentFragment | undefined;
  matcher.lastIndex = 0;
  for (let match = matcher.exec(text); match; match = matcher.exec(text)) {
    fragment ??= document.createDocumentFragment();
    if (match.index > last) fragment.append(text.slice(last, match.index));
    const mark = document.createElement("mark");
    mark.className = HIGHLIGHT_CLASS;
    mark.textContent = mark.dataset.vocabWord = match[0];
    mark.dataset.vocabKey = match[0].toLowerCase();
    fragment.append(mark);
    last = match.index + match[0].length;
  }
  if (!fragment) return;
  if (last < text.length) fragment.append(text.slice(last));
  node.replaceWith(fragment);
}

function onHover(event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  if (!target || !target.classList?.contains(HIGHLIGHT_CLASS)) return;
  const key = target.dataset.vocabKey || "";
  const translation = translations.get(key);
  if (!translation) return;
  showTooltip(target, translation);
}

function onLeave(event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  if (!target || !target.classList?.contains(HIGHLIGHT_CLASS)) return;
  hideTooltip();
}

function ensureTooltip(): HTMLDivElement {
  if (tooltip) return tooltip;
  tooltip = document.createElement("div");
  tooltip.className = "__polyglot_vocab_tooltip__";
  document.documentElement.appendChild(tooltip);
  return tooltip;
}

function showTooltip(anchor: HTMLElement, text: string): void {
  const tooltip = ensureTooltip();
  tooltip.textContent = text;
  const rect = anchor.getBoundingClientRect();
  const margin = 10;
  tooltip.style.left = "0px";
  tooltip.style.top = "0px";
  tooltip.classList.add("visible");
  requestAnimationFrame(() => {
    const tipRect = tooltip.getBoundingClientRect();
    let left = rect.left;
    let top = rect.bottom + margin;
    if (left + tipRect.width > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - tipRect.width - margin);
    }
    if (top + tipRect.height > window.innerHeight - margin) {
      top = Math.max(margin, rect.top - tipRect.height - margin);
    }
    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.style.top = `${Math.round(top)}px`;
  });
}

function hideTooltip(): void {
  tooltip?.classList.remove("visible");
}
