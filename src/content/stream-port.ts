// Chrome can disconnect a port before its owner receives onDisconnect.
export function disconnectPort(port: chrome.runtime.Port): void {
  try {
    port.disconnect();
  } catch {
    // Already closed by the browser.
  }
}

export function abortPort(port: chrome.runtime.Port): void {
  try {
    port.postMessage({ type: "translate:stream:abort" });
  } catch {
    // The worker may already have gone away.
  }
  disconnectPort(port);
}
