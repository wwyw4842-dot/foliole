import { attachRipple } from "@shared/ripple";
import type { BubbleController, BubbleProps } from "./Bubble";
import type { mountBubble } from "./mountBubble";

const loadRenderer = () => import("./mountBubble");

export interface BubbleHandle {
  show(props: BubbleProps): void;
  showTrigger(position: { x: number; y: number }, label: string, onClick: () => void): void;
  hideTrigger(): void;
  prepare(): void;
  hide(): void;
  dispose(): void;
  updateStream(chunk: { translatedText?: string; isError?: boolean; errorMessage?: string }): void;
  isVisible(): boolean;
  isPinned(): boolean;
  unpin(): void;
  setTheme(theme: string): void;
}

export function createBubbleHost(onHide?: () => void): BubbleHandle {
  document.getElementById("__polyglot_host__")?.remove();
  const hostElement = document.createElement("div");
  hostElement.id = "__polyglot_host__";
  hostElement.style.cssText =
    "all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483647;";
  const shadow = hostElement.attachShadow({ mode: "open" });

  const mount = document.createElement("div");
  mount.className = "poly-root";
  mount.style.position = "absolute";
  mount.style.inset = "0";
  mount.style.pointerEvents = "none";
  shadow.appendChild(mount);
  document.documentElement.appendChild(hostElement);

  const detachRipple = attachRipple();
  let renderer: ReturnType<typeof mountBubble> | undefined;
  let loading = false;
  let state: BubbleController = {
    visible: false,
    pinned: false,
    trigger: null,
    bubble: null,
  };

  const render = () => {
    if (renderer) renderer.update(state);
    else if (!loading && hostElement.isConnected && (state.visible || state.trigger)) void load();
  };

  async function load() {
    loading = true;
    try {
      const { mountBubble } = await loadRenderer();
      // Selection, streaming, and re-injection can all change the host while loading.
      if (!hostElement.isConnected || !(state.visible || state.trigger)) return;
      renderer = mountBubble(shadow, mount, setPinned, hide);
      renderer.update(state);
    } finally {
      loading = false;
    }
  }

  const setPinned = (value: boolean) => {
    state = { ...state, pinned: value };
    render();
  };

  const hide = () => {
    onHide?.();
    state = { ...state, visible: false, bubble: null, pinned: false };
    render();
  };

  return {
    prepare: () => { void loadRenderer(); },
    show(props) {
      state = { ...state, visible: true, bubble: props };
      render();
    },
    showTrigger(position, label, onClick) {
      state = { ...state, trigger: { position, label, onClick } };
      render();
    },
    hideTrigger() {
      state = { ...state, trigger: null };
      render();
    },
    hide,
    dispose() {
      onHide?.();
      detachRipple();
      hostElement.remove();
      renderer?.unmount();
      renderer = undefined;
    },
    updateStream(chunk) {
      if (!state.bubble) return;
      state = {
        ...state,
        bubble: {
          ...state.bubble,
          translatedText: chunk.translatedText ?? state.bubble.translatedText,
          state: chunk.isError
            ? "error"
            : state.bubble.state === "streaming"
              ? "streaming"
              : state.bubble.state,
          errorMessage: chunk.errorMessage,
        },
      };
      render();
    },
    isVisible: () => state.visible,
    isPinned: () => state.pinned,
    unpin: () => setPinned(false),
    setTheme(theme: string) {
      if (theme === "system") {
        hostElement.removeAttribute("data-poly-theme");
      } else {
        hostElement.setAttribute("data-poly-theme", theme);
      }
    },
  };
}
