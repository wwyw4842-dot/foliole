export function attachRipple() {
  const onDown = (event: PointerEvent) => {
    const button = event.composedPath().find(
      (node): node is HTMLElement => node instanceof Element && node.classList.contains("poly-ripple")
    ) ?? (event.target instanceof Element ? event.target.closest<HTMLElement>(".poly-ripple") : null);
    if (!button) return;

    const rect = button.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    button.style.setProperty("--rx", `${x.toFixed(2)}%`);
    button.style.setProperty("--ry", `${y.toFixed(2)}%`);
  };
  document.addEventListener("pointerdown", onDown, true);
  return () => document.removeEventListener("pointerdown", onDown, true);
}
