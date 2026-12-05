import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { send } from "@shared/messaging-client";
import type { VocabularyEntry } from "@shared/types";
import { disableVocabHighlight, enableVocabHighlight, refreshVocabHighlight } from "./highlighter";

vi.mock("@shared/messaging-client", () => ({ send: vi.fn() }));
const list = (...pairs: string[][]): VocabularyEntry[] =>
  pairs.map(([word, translation]) => ({ word, translation } as VocabularyEntry));
const marks = () => [...document.querySelectorAll<HTMLElement>("mark.polyglot-vocab-mark")];
const lookup = vi.mocked(send);

beforeEach(() => {
  document.body.innerHTML = "";
  lookup.mockReset();
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => fn(0));
});
afterEach(() => {
  disableVocabHighlight();
  vi.unstubAllGlobals();
});

it("preserves case, longest matches, CJK, punctuation and host text", async () => {
  document.body.innerHTML = "<p>New IDEA, IDEA, superidea, 气象站, 气象 and pre v2.0.</p>";
  const original = document.body.innerHTML;
  lookup.mockResolvedValue(list(["idea", "想法"], ["new idea", "新点子"], ["气象", "气象"], ["气象站", "站"], ["v2.0", "版本"]));
  await enableVocabHighlight();
  expect(marks().map(m => m.textContent)).toEqual(["New IDEA", "IDEA", "气象站", "气象", "v2.0"]);
  disableVocabHighlight();
  expect(document.body.innerHTML).toBe(original);
  expect(document.querySelector("[data-polyglot-highlighted]")).toBeNull();
});

it("retains mark identity when only glosses change and uses the latest tooltip", async () => {
  document.body.innerHTML = "<p>harbor</p>";
  lookup.mockResolvedValueOnce(list(["harbor", "old"])).mockResolvedValueOnce(list(["harbor", "new"]));
  await enableVocabHighlight();
  const [mark] = marks();
  await refreshVocabHighlight();
  expect(marks()[0]).toBe(mark);
  mark.dispatchEvent(new MouseEvent("mouseover", {bubbles:true}));
  expect(document.querySelector(".__polyglot_vocab_tooltip__")?.textContent).toBe("new");
});

it("rescans changed page text and new dictionary entries, including removal", async () => {
  document.body.innerHTML = "<p>harbor green</p><p>absent</p>";
  lookup.mockResolvedValue(list(["harbor", "港口"]));
  await enableVocabHighlight();
  document.querySelectorAll("p")[1].firstChild!.nodeValue = "harbor";
  await refreshVocabHighlight();
  expect(marks().map(m => m.textContent)).toEqual(["harbor", "harbor"]);
  lookup.mockResolvedValue(list(["green", "绿色"]));
  await refreshVocabHighlight();
  expect(marks().map(m => m.textContent)).toEqual(["green"]);
});

it("keeps page and extension controls intact including nested and newly added text", async () => {
  document.body.innerHTML = "<p>harbor</p><pre><i>harbor</i></pre><button><b>harbor</b></button><div contenteditable='true'>harbor</div><div data-polyglot-translation-host><p>harbor</p></div><div id='__polyglot_host__'><p>harbor</p></div>";
  lookup.mockResolvedValue(list(["harbor", "港口"]));
  await enableVocabHighlight();
  expect(marks()).toHaveLength(1);
  const ordinary = document.createElement("p");
  ordinary.textContent = "harbor";
  document.body.append(ordinary);
  document.querySelector("pre i")!.append("harbor");
  await vi.waitFor(() => expect(marks()).toHaveLength(2));
  expect(document.querySelector("pre mark")).toBeNull();
  ordinary.setAttribute("contenteditable","true");
  await refreshVocabHighlight();
  expect(marks()).toHaveLength(1);
});

it("discards a late dictionary response after disable or a replacement refresh", async () => {
  document.body.innerHTML = "<p>harbor green</p>";
  let complete!: (rows: VocabularyEntry[]) => void;
  lookup.mockImplementationOnce(() => new Promise(resolve => {complete = resolve;}));
  const disabled = enableVocabHighlight();
  disableVocabHighlight();
  complete(list(["harbor", "港口"]));
  await disabled;
  expect(marks()).toHaveLength(0);

  lookup.mockImplementationOnce(() => new Promise(resolve => {complete = resolve;}));
  const old = enableVocabHighlight();
  lookup.mockResolvedValue(list(["green", "绿色"]));
  await refreshVocabHighlight();
  complete(list(["harbor", "港口"]));
  await old;
  expect(marks().map(m => m.textContent)).toEqual(["green"]);
});
