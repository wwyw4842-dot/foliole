import { StrictMode, type ReactElement } from "react";
import { createRoot } from "react-dom/client";

export function mountExtensionPage(app: ReactElement) {
  const root = document.getElementById("root");
  if (root) createRoot(root).render(<StrictMode>{app}</StrictMode>);
}
