import { createRoot } from "react-dom/client";
import { Bubble, type BubbleController } from "./Bubble";
import bubbleCss from "./bubble.css?inline";

export function mountBubble(
  shadow: ShadowRoot,
  mount: HTMLElement,
  onPinChange: (pinned: boolean) => void,
  onClose: () => void
) {
  const sheet = new CSSStyleSheet();
  try {
    sheet.replaceSync(bubbleCss);
    shadow.adoptedStyleSheets = [sheet];
  } catch {
    const style = document.createElement("style");
    style.textContent = bubbleCss;
    shadow.appendChild(style);
  }

  const root = createRoot(mount);
  return {
    update(controller: BubbleController) {
      root.render(<Bubble controller={controller} onPinChange={onPinChange} onClose={onClose} />);
    },
    unmount: () => root.unmount(),
  };
}
