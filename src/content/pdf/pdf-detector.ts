/**
 * Detect if the current page is hosting a PDF (either native browser viewer
 * or a pdf.js based viewer). For native Chrome viewers we rely on the
 * embed/iframe element of type `application/pdf`. For browser-rendered pdfs
 * (arxiv, web-view) we watch the document's text-layer nodes that pdf.js
 * generates.
 */

const TEXT_LAYERS = ".textLayer, .textlayer, [data-pdfjs-text-layer]";

export function isPdfPage(): boolean {
  return document.contentType === "application/pdf" ||
    document.querySelector(`embed[type="application/pdf"], object[type="application/pdf"], ${TEXT_LAYERS}`) !== null;
}

export function observePdfTextLayers(callback: (layer: HTMLElement) => void): () => void {
  const visitLayers = (root: ParentNode) => {
    root.querySelectorAll(TEXT_LAYERS).forEach((node) => {
      if (node instanceof HTMLElement) callback(node);
    });
  };
  visitLayers(document);
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      mutation.addedNodes.forEach((node) => {
        if (!(node instanceof HTMLElement)) return;
        if (node.matches(TEXT_LAYERS)) callback(node);
        visitLayers(node);
      });
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  return () => observer.disconnect();
}
