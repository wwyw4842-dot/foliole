import { useEffect, useState } from "react";
import type { TranslationResult } from "@shared/types";

export type LatestPayload = TranslationResult & {
  from?: string;
  to?: string;
  ts?: number;
  context?: string;
  url?: string | null;
  pageTitle?: string | null;
  domain?: string | null;
};

export function useLatestResult() {
  const [data, setData] = useState<LatestPayload | null>(null);
  useEffect(() => {
    void chrome.storage.local.get("latestSidePanelResult").then((res) => {
      setData((res.latestSidePanelResult as LatestPayload) || null);
    });
    const listener = (changes: { [key: string]: chrome.storage.StorageChange }, area: string) => {
      if (area !== "local" || !changes.latestSidePanelResult) return;
      setData((changes.latestSidePanelResult.newValue as LatestPayload) || null);
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, []);

  return [data, setData] as const;
}
