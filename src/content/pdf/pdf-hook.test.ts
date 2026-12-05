import { afterEach, expect, it, vi } from "vitest";
import { send } from "@shared/messaging-client";
import { DEFAULT_SETTINGS } from "@shared/types";
import { enablePdfMode, disablePdfMode } from "./pdf-hook";

vi.mock("@shared/messaging-client", () => ({ send: vi.fn() }));

afterEach(() => {
  disablePdfMode();
  document.body.replaceChildren();
  vi.mocked(send).mockReset();
});

it("drops old PDF jobs after disabling and translates the same layers on re-enable", async () => {
  document.body.innerHTML = '<div class="textLayer">pdf source</div>'.repeat(5);
  const pending: Array<(result: {translatedText: string}) => void> = [];
  vi.mocked(send).mockImplementation(() => new Promise(resolve => {pending.push(resolve);}));
  enablePdfMode(DEFAULT_SETTINGS);
  await vi.waitFor(() => expect(pending).toHaveLength(3));
  disablePdfMode();

  vi.mocked(send).mockResolvedValue({translatedText:"current"});
  enablePdfMode(DEFAULT_SETTINGS);
  for (const done of pending) done({translatedText:"obsolete"});
  await vi.waitFor(() => {
    expect([...document.querySelectorAll('[data-polyglot-pdf-translation]')].map(e=>e.textContent)).toEqual(Array(5).fill("current"));
  });
  expect(send).toHaveBeenCalledTimes(8);
  disablePdfMode();
  expect(document.querySelector('[data-polyglot-pdf-translation]')).toBeNull();
});
