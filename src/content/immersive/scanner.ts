const BLOCK_SELECTOR = "p, h1, h2, h3, h4, h5, h6, li, blockquote, dd, figcaption";
const IGNORE_CLASS = "polyglot-immersive-ignore";
const TRANSLATION_ATTR = "data-polyglot-translation-host";

export interface ImmersiveBlock {
  node: HTMLElement;
  text: string;
}

export function collectBlocks(root: HTMLElement | Document = document): ImmersiveBlock[] {
  const blocks: ImmersiveBlock[] = [];
  const elements = root instanceof Document ? root.body : root;
  if (!elements) return blocks;
  const scope = elements.querySelectorAll(BLOCK_SELECTOR);
  scope.forEach((node) => {
    if (!(node instanceof HTMLElement)) return;
    if (node.classList.contains(IGNORE_CLASS) || node.closest(`[${TRANSLATION_ATTR}]`)) return;
    const text = extractText(node);
    if (text.length < 2 || text.length > 4000) return;
    blocks.push({ node, text });
  });
  return blocks;
}

function extractText(node: HTMLElement): string {
  // A detached clone uses textContent for innerText. Ordinary blocks need no clone.
  if (node.firstElementChild && node.querySelector("script, style, noscript")) {
    const clone = node.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("script, style, noscript").forEach((child) => child.remove());
    return (clone.textContent ?? "").trim().replace(/\s+/g, " ");
  }
  return (node.textContent ?? "").trim().replace(/\s+/g, " ");
}

export function markTranslationHost(host: HTMLElement): void {
  host.setAttribute(TRANSLATION_ATTR, "true");
  host.classList.add(IGNORE_CLASS);
}

export function clearImmersive(): void {
  document.querySelectorAll(`[${TRANSLATION_ATTR}]`).forEach((el) => el.remove());
  document.querySelectorAll("[data-polyglot-original]").forEach((el) => {
    el.removeAttribute("data-polyglot-original");
  });
}
