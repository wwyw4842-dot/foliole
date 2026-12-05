import { afterEach, describe, expect, it, vi } from "vitest";
import { createBubbleHost, type BubbleHandle } from "../src/content/bubble/BubbleHost";
import type { BubbleProps } from "../src/content/bubble/Bubble";

const root = vi.hoisted(() => ({ render: vi.fn(), unmount: vi.fn() }));
const createRoot = vi.hoisted(() => vi.fn(() => root));
vi.mock("react-dom/client", () => ({ createRoot }));
const card: BubbleProps = {
  originalText: "word", translatedText: "first", provider: "test",
  state: "streaming", position: { x: 25, y: 40 },
};
let host: BubbleHandle;

describe("bubble host lifecycle", () => {
  afterEach(() => {
    host.dispose();
    document.body.replaceChildren();
    vi.clearAllMocks();
  });

  it("installs the themed shadow host and ripple before the first selection", async () => {
    host = createBubbleHost();
    host.setTheme("dark");
    const element = document.querySelector("#__polyglot_host__")!;
    expect(element.getAttribute("data-poly-theme")).toBe("dark");
    expect(element.shadowRoot?.querySelector(".poly-root")).toBeTruthy();
    const button = document.createElement("button");
    button.className = "poly-ripple";
    document.body.append(button);
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 20, 40));
    button.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 10, clientY: 10 }));
    expect(button.style.getPropertyValue("--rx")).toBe("50.00%");
    expect(button.style.getPropertyValue("--ry")).toBe("25.00%");
    host.prepare();
    host.hideTrigger();
    await vi.dynamicImportSettled();
    expect(createRoot).not.toHaveBeenCalled();
  });

  it("cancels pending work immediately on programmatic dismissal", async () => {
    const cancel = vi.fn();
    host = createBubbleHost(cancel);
    host.show(card);
    expect(host.isVisible()).toBe(true);
    host.hide();
    expect(cancel).toHaveBeenCalledOnce();
    expect(host.isVisible()).toBe(false);
    await vi.dynamicImportSettled();
    expect(createRoot).not.toHaveBeenCalled();
  });

  it("renders only the current trigger and streaming result, then handles pin and close", async () => {
    const cancel = vi.fn();
    host = createBubbleHost(cancel);
    host.showTrigger(card.position, "old", vi.fn());
    host.hideTrigger();
    host.show(card);
    host.updateStream({ translatedText: "latest" });
    await vi.dynamicImportSettled();
    expect(createRoot).toHaveBeenCalledOnce();
    expect(root.render).toHaveBeenCalledOnce();
    const props = root.render.mock.calls[0][0].props;
    expect(props.controller).toMatchObject({ visible: true, trigger: null, bubble: { translatedText: "latest" } });
    props.onPinChange(true);
    expect(host.isPinned()).toBe(true);
    props.onClose();
    expect(cancel).toHaveBeenCalledOnce();
    expect(host.isVisible()).toBe(false);
    expect(host.isPinned()).toBe(false);
  });

  it("discards a pending renderer on re-injection and unmounts the rendered root on disposal", async () => {
    const old = createBubbleHost();
    old.show(card);
    old.dispose();
    host = createBubbleHost();
    host.showTrigger(card.position, "new", vi.fn());
    await vi.dynamicImportSettled();
    expect(createRoot).toHaveBeenCalledOnce();
    expect(root.render.mock.calls[0][0].props.controller.trigger.label).toBe("new");
    host.dispose();
    expect(root.unmount).toHaveBeenCalledOnce();
  });
});
